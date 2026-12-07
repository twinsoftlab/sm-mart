import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';
import {
  calculateAnalyticsSummary,
  calculateCartSummary,
  formatOrderNumber,
  formatPkr,
  recalculateOrderAfterWeighing,
  selectFefoBatches,
} from './src/lib/commerce.ts';
import {
  getJazzCashAdapterStatus,
  resolveGatewayAvailability,
} from './src/lib/payments.ts';
import {
  INITIAL_BANNERS,
  INITIAL_BATCHES,
  INITIAL_BRANDS,
  INITIAL_CATEGORIES,
  INITIAL_COUPONS,
  INITIAL_DELIVERY_SLOTS,
  INITIAL_PRODUCTS,
  INITIAL_PROMO_ANNOUNCEMENT,
  INITIAL_REVIEWS,
  INITIAL_RIDERS,
  INITIAL_SERVICE_ZONES,
  INITIAL_STAFF,
  INITIAL_STORE_SETTINGS,
} from './src/lib/seedData.ts';
import {
  calculateOrderPointsEarned,
  LOYALTY_DAILY_CHECKIN_POINTS,
  LOYALTY_PROFILE_BONUS_POINTS,
  LOYALTY_WELCOME_POINTS,
  validatePointsRedemption,
} from './src/lib/loyalty.ts';
import { normalizePromoAnnouncementUpdate } from './src/lib/promoModal.ts';
import {
  getEffectiveProductPricePaisa,
  removePriceDropAlert,
  triggerPriceDropAlertsForProduct,
  upsertPriceDropAlert,
} from './src/lib/priceAlerts.ts';
import {
  isValidOrderNumberFormat,
  normalizeOrderNumberInput,
  toPublicOrderTracking,
} from './src/lib/tracking.ts';
import {
  Banner,
  Brand,
  CartItem,
  Category,
  Coupon,
  DeliverySlot,
  GatewayAvailability,
  InventoryMovement,
  LoyaltyAccount,
  LoyaltyTransactionType,
  LoyaltyVoucher,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PriceDropAlert,
  Product,
  ProductBatch,
  PromoAnnouncement,
  Review,
  Rider,
  ServiceZone,
  SM_MART_INFO,
  StaffMember,
  StaffRole,
  StoreSettings,
} from './src/lib/types.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface StoredUser {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  passwordHash: string;
  salt: string;
  role: 'customer' | StaffRole;
  createdAt: string;
}

interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: 'customer' | StaffRole;
  exp: number;
}

// Server-authoritative state store
const state = {
  categories: structuredClone(INITIAL_CATEGORIES) as Category[],
  brands: structuredClone(INITIAL_BRANDS) as Brand[],
  products: structuredClone(INITIAL_PRODUCTS) as Product[],
  batches: structuredClone(INITIAL_BATCHES) as ProductBatch[],
  movements: [] as InventoryMovement[],
  zones: structuredClone(INITIAL_SERVICE_ZONES) as ServiceZone[],
  slots: structuredClone(INITIAL_DELIVERY_SLOTS) as DeliverySlot[],
  settings: structuredClone(INITIAL_STORE_SETTINGS) as StoreSettings,
  coupons: structuredClone(INITIAL_COUPONS) as Coupon[],
  riders: structuredClone(INITIAL_RIDERS) as Rider[],
  reviews: structuredClone(INITIAL_REVIEWS) as Review[],
  banners: structuredClone(INITIAL_BANNERS) as Banner[],
  promoAnnouncement: structuredClone(INITIAL_PROMO_ANNOUNCEMENT) as PromoAnnouncement,
  staff: structuredClone(INITIAL_STAFF) as StaffMember[],
  orders: [] as Order[],
  orderSequence: 0,
  users: new Map<string, StoredUser>(),
  loyaltyAccounts: new Map<string, LoyaltyAccount>(),
  couponOwners: new Map<string, string>(),
  claimedAdminHash: null as { hash: string; salt: string } | null,
  newsletterSubscribers: new Set<string>(),
  priceDropAlerts: [] as PriceDropAlert[],
};

let firebaseCertCache: { certs: Record<string, string>; expiresAt: number } | null = null;
const FIREBASE_PROJECT_ID = (() => {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId || 'gen-lang-client-0570314017';
  } catch {
    return 'gen-lang-client-0570314017';
  }
})();

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (firebaseCertCache && firebaseCertCache.expiresAt > Date.now()) {
    return firebaseCertCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const certs = (await resp.json()) as Record<string, string>;
  firebaseCertCache = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  sub: string;
  email: string;
  name: string;
  emailVerified: boolean;
}> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token header.');
  }
  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown Firebase signing key.');
  }
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const isValid = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
  if (!isValid) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    throw new Error('Firebase token claims expired or invalid.');
  }
  return {
    sub: payload.sub,
    email: (payload.email || '').toLowerCase(),
    name: payload.name || payload.email || 'SM MART Customer',
    emailVerified: Boolean(payload.email_verified),
  };
}

function getOrCreateLoyaltyAccount(userId: string, preferredAreaId?: string): LoyaltyAccount {
  const existing = state.loyaltyAccounts.get(userId);
  if (existing) {
    if (preferredAreaId && !existing.preferredAreaId) {
      existing.preferredAreaId = preferredAreaId;
    }
    return existing;
  }
  const nowIso = new Date().toISOString();
  const account: LoyaltyAccount = {
    userId,
    pointsBalance: LOYALTY_WELCOME_POINTS,
    lifetimeEarned: LOYALTY_WELCOME_POINTS,
    lifetimeRedeemed: 0,
    profileBonusClaimed: false,
    preferredAreaId: preferredAreaId || state.zones[0]?.id,
    transactions: [
      {
        id: `ltx_${crypto.randomUUID().slice(0, 8)}`,
        type: 'earn_welcome',
        pointsDelta: LOYALTY_WELCOME_POINTS,
        balanceAfter: LOYALTY_WELCOME_POINTS,
        description: 'SM MART Loyalty Welcome Bonus',
        reference: 'WELCOME',
        createdAt: nowIso,
      },
    ],
    vouchers: [],
    updatedAt: nowIso,
  };
  state.loyaltyAccounts.set(userId, account);
  return account;
}

function addPointsTransaction(
  account: LoyaltyAccount,
  type: LoyaltyTransactionType,
  pointsDelta: number,
  description: string,
  reference?: string
) {
  const nowIso = new Date().toISOString();
  account.pointsBalance = Math.max(0, account.pointsBalance + pointsDelta);
  if (pointsDelta > 0) {
    account.lifetimeEarned += pointsDelta;
  } else if (type === 'redeem_voucher') {
    account.lifetimeRedeemed += Math.abs(pointsDelta);
  }
  account.transactions.unshift({
    id: `ltx_${crypto.randomUUID().slice(0, 8)}`,
    type,
    pointsDelta,
    balanceAfter: account.pointsBalance,
    description,
    reference,
    createdAt: nowIso,
  });
  account.transactions = account.transactions.slice(0, 100);
  account.updatedAt = nowIso;
}

function findStoredUserById(userId: string): StoredUser | undefined {
  for (const u of state.users.values()) {
    if (u.id === userId) return u;
  }
  return undefined;
}

function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password: string, hash: string, salt: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

function signToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getGatewayAvailability(): GatewayAvailability {
  return resolveGatewayAvailability(process.env);
}

function timingSafeCompareText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function stripPublicProductCost(product: Product): Omit<Product, 'purchaseCostPaisa'> & { purchaseCostPaisa: number } {
  return {
    ...product,
    purchaseCostPaisa: 0,
  };
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

function attachSession(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const verified = verifyToken(token);
    if (verified) req.session = verified;
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.session) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  next();
}

function requireStaff(roles?: StaffRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.session || req.session.role === 'customer') {
      return res.status(403).json({ error: 'Staff or Administrator permission required.' });
    }
    if (roles && !roles.includes(req.session.role as StaffRole) && req.session.role !== 'super_admin') {
      return res.status(403).json({ error: 'Insufficient role permission for this action.' });
    }
    next();
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(attachSession);

  // SEO Endpoints
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${process.env.APP_URL || ''}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (_req, res) => {
    const base = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const staticPaths = [
      '/',
      '/shop',
      '/categories',
      '/offers',
      '/daily-deals',
      '/best-sellers',
      '/new-arrivals',
      '/track',
      '/about',
      '/contact',
      '/faq',
      '/privacy-policy',
      '/terms',
      '/refund-policy',
    ];
    const catPaths = state.categories.filter((c) => c.isActive).map((c) => `/category/${c.slug}`);
    const prodPaths = state.products.filter((p) => p.isActive).map((p) => `/product/${p.slug}`);
    const urls = [...staticPaths, ...catPaths, ...prodPaths]
      .map((u) => `  <url><loc>${base}${u}</loc></url>`)
      .join('\n');
    res
      .type('application/xml')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
  });

  // Public Bootstrap Endpoint (No private bank account info, no wholesale purchase cost)
  app.get('/api/bootstrap', (_req, res) => {
    res.json({
      storeInfo: SM_MART_INFO,
      categories: state.categories,
      brands: state.brands,
      products: state.products.map(stripPublicProductCost),
      zones: state.zones,
      slots: state.slots,
      settings: state.settings,
      banners: state.banners,
      promoAnnouncement: state.promoAnnouncement,
      reviews: state.reviews.filter((r) => r.isApproved),
      gatewayAvailability: getGatewayAvailability(),
    });
  });

  // Coupon Validation
  app.post('/api/coupons/validate', (req: AuthedRequest, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const coupon = state.coupons.find((c) => c.code.toUpperCase() === code);
    if (!coupon) {
      return res.status(404).json({ error: 'Coupon code not found.' });
    }
    if (!coupon.isActive) {
      return res.status(400).json({ error: 'This coupon or reward voucher has already been used.' });
    }
    const ownerId = state.couponOwners.get(coupon.code.toUpperCase());
    if (ownerId && ownerId !== req.session?.userId) {
      return res.status(403).json({ error: 'Sign in with the customer account that earned this loyalty voucher.' });
    }
    res.json({ coupon });
  });

  // Future-Ready JazzCash Status Endpoint (Disabled for launch; never requires env credentials)
  app.get('/api/payments/jazzcash/status', (_req, res) => {
    const adapter = getJazzCashAdapterStatus(process.env, process.env.APP_URL || '');
    res.json({
      enabled: adapter.isReady,
      architectureReady: true,
      endpointUrl: adapter.endpointUrl,
    });
  });

  // Customer & Staff Auth Routes
  app.get('/api/auth/admin/status', (_req, res) => {
    const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    res.json({
      requiresInitialClaim: !envPasscodeSet && !state.claimedAdminHash,
    });
  });

  app.post('/api/auth/admin/setup', (req, res) => {
    const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    if (envPasscodeSet || state.claimedAdminHash) {
      return res.status(409).json({ error: 'Admin access is already configured.' });
    }
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 6) {
      return res.status(400).json({ error: 'Admin passcode must be at least 6 characters.' });
    }
    state.claimedAdminHash = hashPassword(passcode);
    const token = signToken({
      userId: 'admin_owner',
      email: 'ranamuhammadhamid8@gmail.com',
      name: 'SM MART Admin',
      role: 'super_admin',
    });
    res.json({
      token,
      user: {
        id: 'admin_owner',
        name: 'SM MART Admin',
        email: 'ranamuhammadhamid8@gmail.com',
        role: 'super_admin',
      },
    });
  });

  app.post('/api/auth/admin/login', (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    const roleRequested = (req.body?.role || 'super_admin') as StaffRole;
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    if (envPasscode) {
      if (!timingSafeCompareText(passcode, envPasscode)) {
        return res.status(401).json({ error: 'Invalid admin passcode.' });
      }
    } else if (state.claimedAdminHash) {
      if (!verifyPassword(passcode, state.claimedAdminHash.hash, state.claimedAdminHash.salt)) {
        return res.status(401).json({ error: 'Invalid admin passcode.' });
      }
    } else {
      return res.status(400).json({ error: 'Please complete first-time admin setup first.' });
    }

    const safeRole: StaffRole = ['super_admin', 'store_manager', 'inventory_clerk', 'picker_packer', 'rider'].includes(roleRequested)
      ? roleRequested
      : 'super_admin';

    const token = signToken({
      userId: `staff_${safeRole}`,
      email: 'ranamuhammadhamid8@gmail.com',
      name: safeRole === 'rider' ? 'Haroonabad Rider' : 'SM MART Admin',
      role: safeRole,
    });
    res.json({
      token,
      user: {
        id: `staff_${safeRole}`,
        name: safeRole === 'rider' ? 'Haroonabad Rider' : 'SM MART Admin',
        email: 'ranamuhammadhamid8@gmail.com',
        role: safeRole,
      },
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120),
      email: z.string().email().max(180),
      whatsapp: z.string().min(7).max(30),
      password: z.string().min(6).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all registration fields validly.' });
    }
    const emailLower = parsed.data.email.toLowerCase();
    if (state.users.has(emailLower)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    const { hash, salt } = hashPassword(parsed.data.password);
    const user: StoredUser = {
      id: `cust_${crypto.randomUUID().slice(0, 8)}`,
      name: parsed.data.name,
      email: emailLower,
      whatsapp: parsed.data.whatsapp,
      passwordHash: hash,
      salt,
      role: 'customer',
      createdAt: new Date().toISOString(),
    };
    state.users.set(emailLower, user);
    const loyalty = getOrCreateLoyaltyAccount(user.id);
    const token = signToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: 'customer',
    });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, whatsapp: user.whatsapp, role: 'customer' },
      loyalty,
    });
  });

  app.post('/api/auth/firebase-session', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      return res.status(400).json({ error: 'Firebase ID token is required.' });
    }
    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const isAdminEmail =
        claims.email === 'ranamuhammadhamid8@gmail.com' && claims.emailVerified;
      const role: 'customer' | StaffRole = isAdminEmail ? 'super_admin' : 'customer';
      const loyalty = getOrCreateLoyaltyAccount(claims.sub);
      const token = signToken({
        userId: claims.sub,
        email: claims.email,
        name: claims.name,
        role,
      });
      res.json({
        token,
        user: {
          id: claims.sub,
          name: claims.name,
          email: claims.email,
          role,
        },
        loyalty,
      });
    } catch {
      return res.status(401).json({ error: 'Unable to verify Firebase session.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const emailLower = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const user = state.users.get(emailLower);
    if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const token = signToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, whatsapp: user.whatsapp, role: user.role },
    });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const emailLower = String(req.body?.email || '').trim().toLowerCase();
    if (!emailLower || !emailLower.includes('@')) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    res.json({
      ok: true,
      message:
        'If an account exists for that email, contact SM MART support on WhatsApp (0334-8472472) or sign in with Google to recover access.',
    });
  });

  // Loyalty Program & Customer Profile Routes (Server-Authoritative, Derived From Verified Session)
  app.get('/api/loyalty/me', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session!;
    const loyalty = getOrCreateLoyaltyAccount(session.userId);
    const storedUser = findStoredUserById(session.userId);
    res.json({
      loyalty,
      profile: {
        id: session.userId,
        name: storedUser?.name || session.name,
        email: storedUser?.email || session.email,
        whatsapp: storedUser?.whatsapp || '',
        preferredAreaId: loyalty.preferredAreaId || state.zones[0]?.id || '',
      },
    });
  });

  app.post('/api/loyalty/profile', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      whatsapp: z.string().trim().max(30).optional().default(''),
      preferredAreaId: z.string().max(128).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid full name (at least 2 characters).' });
    }
    const session = req.session!;
    const loyalty = getOrCreateLoyaltyAccount(session.userId, parsed.data.preferredAreaId);
    const storedUser = findStoredUserById(session.userId);
    if (storedUser) {
      storedUser.name = parsed.data.name;
      if (parsed.data.whatsapp) {
        storedUser.whatsapp = parsed.data.whatsapp;
      }
    }
    if (parsed.data.preferredAreaId) {
      const validZone = state.zones.find((z) => z.id === parsed.data.preferredAreaId);
      if (!validZone) {
        return res.status(400).json({ error: 'Selected Haroonabad area is invalid.' });
      }
      loyalty.preferredAreaId = validZone.id;
    }
    loyalty.updatedAt = new Date().toISOString();

    const updatedToken = signToken({
      userId: session.userId,
      email: session.email,
      name: parsed.data.name,
      role: session.role,
    });
    res.json({
      token: updatedToken,
      loyalty,
      user: {
        id: session.userId,
        name: parsed.data.name,
        email: session.email,
        whatsapp: storedUser?.whatsapp || parsed.data.whatsapp || '',
        role: session.role,
      },
    });
  });

  app.post('/api/loyalty/earn-action', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      action: z.enum(['daily_checkin', 'profile_bonus']),
      whatsapp: z.string().trim().max(30).optional(),
      preferredAreaId: z.string().max(128).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid loyalty earn action.' });
    }
    const session = req.session!;
    const loyalty = getOrCreateLoyaltyAccount(session.userId);
    const storedUser = findStoredUserById(session.userId);
    const todayIso = new Date().toISOString().slice(0, 10);

    if (parsed.data.action === 'daily_checkin') {
      if (loyalty.lastCheckInDate === todayIso) {
        return res.status(409).json({
          error: 'Daily store check-in bonus has already been claimed today. Come back tomorrow.',
        });
      }
      loyalty.lastCheckInDate = todayIso;
      addPointsTransaction(
        loyalty,
        'earn_bonus',
        LOYALTY_DAILY_CHECKIN_POINTS,
        `Daily Store Check-In (${todayIso})`,
        `CHECKIN-${todayIso}`
      );
      return res.json({
        loyalty,
        awardedPoints: LOYALTY_DAILY_CHECKIN_POINTS,
        message: `Claimed +${LOYALTY_DAILY_CHECKIN_POINTS} daily check-in points.`,
      });
    }

    if (loyalty.profileBonusClaimed) {
      return res.status(409).json({
        error: 'Profile & WhatsApp completion bonus has already been claimed.',
      });
    }
    const candidateWhatsapp = (parsed.data.whatsapp || storedUser?.whatsapp || '').trim();
    if (candidateWhatsapp.length < 7) {
      return res.status(400).json({
        error: 'Please enter a valid WhatsApp number before claiming your +25 profile bonus.',
      });
    }
    if (storedUser) {
      storedUser.whatsapp = candidateWhatsapp;
    }
    if (parsed.data.preferredAreaId) {
      const validZone = state.zones.find((z) => z.id === parsed.data.preferredAreaId);
      if (validZone) loyalty.preferredAreaId = validZone.id;
    }
    loyalty.profileBonusClaimed = true;
    addPointsTransaction(
      loyalty,
      'earn_bonus',
      LOYALTY_PROFILE_BONUS_POINTS,
      'WhatsApp & Haroonabad Area Verification Bonus',
      'PROFILE-BONUS'
    );
    return res.json({
      loyalty,
      awardedPoints: LOYALTY_PROFILE_BONUS_POINTS,
      message: `Verified profile and awarded +${LOYALTY_PROFILE_BONUS_POINTS} loyalty points.`,
    });
  });

  app.post('/api/loyalty/redeem', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      points: z.number().int().positive().max(100000),
      rewardTitle: z.string().trim().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid whole number of loyalty points.' });
    }
    const session = req.session!;
    const loyalty = getOrCreateLoyaltyAccount(session.userId);
    const check = validatePointsRedemption(loyalty.pointsBalance, parsed.data.points);
    if (check.ok === false) {
      return res.status(400).json({ error: check.error });
    }

    const voucherCode = `SMMLOYAL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const rewardTitle =
      parsed.data.rewardTitle || `Rs. ${Math.round(check.discountPaisa / 100)} Loyalty Voucher`;

    const coupon: Coupon = {
      id: `coup_${crypto.randomUUID().slice(0, 8)}`,
      code: voucherCode,
      discountType: 'fixed',
      value: check.discountPaisa,
      minOrderPaisa: check.minOrderPaisa,
      isActive: true,
    };
    state.coupons.push(coupon);
    state.couponOwners.set(voucherCode, session.userId);

    const voucher: LoyaltyVoucher = {
      id: `vch_${crypto.randomUUID().slice(0, 8)}`,
      code: voucherCode,
      title: rewardTitle,
      pointsSpent: check.points,
      discountPaisa: check.discountPaisa,
      minOrderPaisa: check.minOrderPaisa,
      status: 'active',
      createdAt: nowIso,
    };
    loyalty.vouchers.unshift(voucher);

    addPointsTransaction(
      loyalty,
      'redeem_voucher',
      -check.points,
      `Redeemed ${check.points} pts for ${rewardTitle} (${voucherCode})`,
      voucherCode
    );

    res.status(201).json({
      loyalty,
      voucher,
      coupon,
    });
  });

  app.post('/api/newsletter', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    state.newsletterSubscribers.add(email);
    res.json({ ok: true });
  });

  const priceAlertSubscribeSchema = z.object({
    productId: z.string().trim().min(1, 'Product ID is required.').max(128),
    email: z.string().trim().email('Please enter a valid email address.').max(180),
  });

  app.post('/api/price-alerts', (req, res) => {
    const parsed = priceAlertSubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please enter a valid email address.',
      });
    }
    const product = state.products.find(
      (p) => p.id === parsed.data.productId && p.isActive
    );
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    const result = upsertPriceDropAlert(state.priceDropAlerts, {
      product,
      email: parsed.data.email,
    });
    state.priceDropAlerts = result.alerts;
    res.status(result.alreadySubscribed ? 200 : 201).json({
      ok: true,
      alreadySubscribed: result.alreadySubscribed,
      alert: {
        id: result.alert.id,
        productId: result.alert.productId,
        productName: result.alert.productName,
        subscribedPricePaisa: result.alert.subscribedPricePaisa,
        status: result.alert.status,
        createdAt: result.alert.createdAt,
      },
    });
  });

  app.post('/api/price-alerts/unsubscribe', (req, res) => {
    const parsed = priceAlertSubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid unsubscribe request.',
      });
    }
    const result = removePriceDropAlert(
      state.priceDropAlerts,
      parsed.data.productId,
      parsed.data.email
    );
    state.priceDropAlerts = result.alerts;
    res.json({ ok: true, removed: result.removed });
  });

  app.get('/api/price-alerts/mine', (req: AuthedRequest, res) => {
    if (!req.session?.email) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const emailLower = req.session.email.toLowerCase();
    const mine = state.priceDropAlerts.filter((a) => a.email === emailLower);
    res.json({ alerts: mine });
  });

  // Order Placement (Atomic server-side sequential numbering, FEFO expiry protection & stock deduction)
  app.post('/api/orders', (req: AuthedRequest, res) => {
    const schema = z.object({
      customerName: z.string().min(2).max(120),
      whatsapp: z.string().min(7).max(30),
      email: z.string().email().optional().or(z.literal('')),
      city: z.string().min(2).max(80),
      areaId: z.string().min(1).max(128),
      fullAddress: z.string().min(5).max(400),
      deliveryInstructions: z.string().max(400).optional().default(''),
      deliveryDate: z.string().min(8).max(20),
      deliverySlotId: z.string().min(1).max(128),
      paymentMethod: z.enum(['cod', 'bank_transfer', 'jazzcash', 'easypaisa', 'safepay']),
      couponCode: z.string().max(40).optional(),
      items: z
        .array(
          z.object({
            productId: z.string().min(1),
            variantId: z.string().optional(),
            variantLabel: z.string().min(1),
            unitPricePaisa: z.number().int().positive(),
            quantity: z.number().positive(),
            estimatedWeightGrams: z.number().positive().optional(),
          })
        )
        .min(1)
        .max(100),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please check all required delivery and cart fields.' });
    }

    if (state.settings.temporarilyClosed) {
      return res.status(400).json({
        error: state.settings.closureReason || 'SM MART is temporarily closed for new orders.',
      });
    }

    const gateways = getGatewayAvailability();
    const method = parsed.data.paymentMethod as PaymentMethod;
    if (!gateways[method].enabled) {
      return res.status(400).json({
        error: `${gateways[method].label} is currently disabled until live merchant credentials are configured.`,
      });
    }

    const zone = state.zones.find((z) => z.id === parsed.data.areaId);
    if (!zone || !zone.deliveryAvailable) {
      return res.status(400).json({ error: 'Delivery is not currently available in the selected area.' });
    }

    const slot = state.slots.find((s) => s.id === parsed.data.deliverySlotId && s.isActive);
    if (!slot) {
      return res.status(400).json({ error: 'Selected delivery time slot is unavailable.' });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const validatedCartItems: CartItem[] = [];
    const orderItems: OrderItem[] = [];

    for (const reqItem of parsed.data.items) {
      const product = state.products.find((p) => p.id === reqItem.productId && p.isActive);
      if (!product) {
        return res.status(400).json({ error: `Product ${reqItem.productId} is no longer available.` });
      }
      if (product.availableStock < reqItem.quantity) {
        return res.status(400).json({
          error: `Insufficient stock for ${product.name}. Only ${product.availableStock} left.`,
        });
      }
      const productBatches = state.batches.filter((b) => b.productId === product.id);
      const fefo = selectFefoBatches(productBatches, reqItem.quantity, todayIso);
      if (fefo.shortfall > 0) {
        return res.status(400).json({
          error:
            fefo.blockedExpiredQty > 0
              ? `${product.name} cannot be ordered because available batches are expired and blocked.`
              : `Insufficient active batch stock for ${product.name}.`,
        });
      }

      // Compute server-verified price
      const variant = product.variants.find((v) => v.id === reqItem.variantId);
      let serverUnitPricePaisa = variant
        ? variant.discountPricePaisa ?? variant.pricePaisa
        : product.discountPricePaisa ?? product.sellingPricePaisa;

      if (reqItem.estimatedWeightGrams && product.productType === 'weight_based' && !variant) {
        const basePaisa = product.discountPricePaisa ?? product.sellingPricePaisa;
        serverUnitPricePaisa = Math.round((basePaisa * reqItem.estimatedWeightGrams) / 1000);
      }

      const lineTotal = Math.round(serverUnitPricePaisa * reqItem.quantity);
      validatedCartItems.push({
        id: `${product.id}_${reqItem.variantId || 'custom'}`,
        productId: product.id,
        productName: product.name,
        productSlug: product.slug,
        sku: product.sku,
        imageUrl: product.images[0],
        categoryId: product.categoryId,
        unit: product.unit,
        productType: product.productType,
        variantId: reqItem.variantId,
        variantLabel: reqItem.variantLabel,
        unitPricePaisa: serverUnitPricePaisa,
        quantity: reqItem.quantity,
        estimatedWeightGrams: reqItem.estimatedWeightGrams ?? variant?.weightGramsOrMl,
      });

      orderItems.push({
        id: `oi_${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        unit: product.unit,
        productType: product.productType,
        variantLabel: reqItem.variantLabel,
        unitPricePaisa: serverUnitPricePaisa,
        orderedQuantity: reqItem.quantity,
        estimatedWeightGrams: reqItem.estimatedWeightGrams ?? variant?.weightGramsOrMl,
        estimatedLineTotalPaisa: lineTotal,
        finalLineTotalPaisa: lineTotal,
        picked: false,
      });
    }

    const coupon = parsed.data.couponCode
      ? state.coupons.find((c) => c.code.toUpperCase() === parsed.data.couponCode?.trim().toUpperCase()) || null
      : null;

    if (coupon) {
      const ownerId = state.couponOwners.get(coupon.code.toUpperCase());
      if (ownerId && ownerId !== req.session?.userId) {
        return res.status(403).json({
          error: 'This loyalty voucher belongs to a different SM MART customer account.',
        });
      }
      if (!coupon.isActive) {
        return res.status(400).json({
          error: `Coupon ${coupon.code} is inactive or has already been redeemed.`,
        });
      }
    }

    const summary = calculateCartSummary(validatedCartItems, coupon, zone, state.settings);
    if (!summary.meetsMinimumOrder && summary.minOrderPaisa !== null) {
      return res.status(400).json({
        error: `Minimum order of ${formatPkr(summary.minOrderPaisa)} is required for ${zone.areaName}.`,
      });
    }

    // Deduct stock transactionally via FEFO
    const nowIso = new Date().toISOString();
    state.orderSequence += 1;
    const orderNumber = formatOrderNumber(state.orderSequence, 2026);
    const actorName = req.session?.name || parsed.data.customerName;

    for (const item of orderItems) {
      const product = state.products.find((p) => p.id === item.productId)!;
      product.availableStock = Math.max(0, Number((product.availableStock - item.orderedQuantity).toFixed(2)));
      const productBatches = state.batches.filter((b) => b.productId === product.id);
      const fefo = selectFefoBatches(productBatches, item.orderedQuantity, todayIso);
      for (const alloc of fefo.allocated) {
        const batch = state.batches.find((b) => b.id === alloc.batchId);
        if (batch) {
          batch.quantity = Math.max(0, Number((batch.quantity - alloc.quantity).toFixed(2)));
        }
      }
      state.movements.unshift({
        id: `mov_${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productName: product.name,
        type: 'deduct',
        quantityDelta: -item.orderedQuantity,
        reference: orderNumber,
        actorName,
        note: 'Order placed & FEFO stock allocated',
        createdAt: nowIso,
      });
    }

    // Consume single-use loyalty voucher if applied cleanly
    if (coupon && !summary.couponError) {
      const ownerId = state.couponOwners.get(coupon.code.toUpperCase());
      if (ownerId) {
        const ownerLoyalty = state.loyaltyAccounts.get(ownerId);
        const voucher = ownerLoyalty?.vouchers.find(
          (v) => v.code.toUpperCase() === coupon.code.toUpperCase() && v.status === 'active'
        );
        if (voucher) {
          voucher.status = 'used';
          voucher.usedOrderNumber = orderNumber;
          coupon.isActive = false;
        }
      }
    }

    let earnedPoints = 0;
    let updatedLoyalty: LoyaltyAccount | undefined;
    if (req.session?.userId) {
      const loyaltyAccount = getOrCreateLoyaltyAccount(req.session.userId, zone.id);
      earnedPoints = calculateOrderPointsEarned(
        Math.max(0, summary.subtotalPaisa - summary.discountPaisa),
        loyaltyAccount.lifetimeEarned
      );
      if (earnedPoints > 0) {
        addPointsTransaction(
          loyaltyAccount,
          'earn_order',
          earnedPoints,
          `Earned from order ${orderNumber} (${formatPkr(summary.subtotalPaisa - summary.discountPaisa)})`,
          orderNumber
        );
      }
      updatedLoyalty = loyaltyAccount;
    }

    const newOrder: Order = {
      id: `ord_${crypto.randomUUID().slice(0, 10)}`,
      orderNumber,
      userId: req.session?.userId || `guest_${crypto.randomUUID().slice(0, 8)}`,
      isGuest: !req.session,
      customerName: parsed.data.customerName,
      whatsapp: parsed.data.whatsapp,
      email: parsed.data.email || '',
      city: parsed.data.city,
      areaId: zone.id,
      areaName: zone.areaName,
      fullAddress: parsed.data.fullAddress,
      deliveryInstructions: parsed.data.deliveryInstructions,
      deliveryDate: parsed.data.deliveryDate,
      deliverySlotId: slot.id,
      deliverySlotLabel: slot.label,
      items: orderItems,
      subtotalPaisa: summary.subtotalPaisa,
      discountPaisa: summary.discountPaisa,
      deliveryFeePaisa: summary.deliveryFeePaisa,
      deliveryFeeConfirmed: summary.deliveryFeeConfirmed,
      estimatedTotalPaisa: summary.totalPaisa,
      finalTotalPaisa: summary.totalPaisa,
      couponCode: coupon && !summary.couponError ? coupon.code : undefined,
      status: 'new_order',
      paymentMethod: method,
      paymentStatus:
        method === 'bank_transfer' ? 'awaiting_whatsapp_confirmation' : 'pending',
      statusHistory: [
        {
          status: 'new_order',
          note:
            method === 'bank_transfer'
              ? 'Order placed. Bank transfer confirmation pending via SM MART WhatsApp (0334-8472472).'
              : 'Order placed and queued for SM MART Haroonabad store confirmation.',
          actor: actorName,
          timestamp: nowIso,
        },
      ],
      priceChangeHistory: [],
      loyaltyPointsEarned: earnedPoints > 0 ? earnedPoints : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    state.orders.unshift(newOrder);
    res.status(201).json({ order: newOrder, loyalty: updatedLoyalty });
  });

  app.get('/api/orders/track/:orderNumber', (req, res) => {
    const num = normalizeOrderNumberInput(String(req.params.orderNumber || ''));
    if (!isValidOrderNumberFormat(num)) {
      return res.status(400).json({
        error: 'Enter a valid SM MART Order ID format (e.g. SMM-2026-000001).',
      });
    }
    const order = state.orders.find((o) => o.orderNumber.toUpperCase() === num);
    if (!order) {
      return res.status(404).json({
        error: `Order ${num} was not found. Double-check your confirmation or message SM MART on WhatsApp (${SM_MART_INFO.whatsappDisplay}).`,
      });
    }
    res.json({ tracking: toPublicOrderTracking(order) });
  });

  app.get('/api/orders/mine', requireAuth, (req: AuthedRequest, res) => {
    const orders = state.orders.filter(
      (o) => o.userId === req.session!.userId || (req.session!.email && o.email.toLowerCase() === req.session!.email.toLowerCase())
    );
    res.json({ orders });
  });

  app.post('/api/orders/:orderNumber/customer-action', (req: AuthedRequest, res) => {
    const num = normalizeOrderNumberInput(String(req.params.orderNumber || ''));
    const order = state.orders.find((o) => o.orderNumber.toUpperCase() === num);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const actionSchema = z.object({
      action: z.enum(['request_cancel', 'approve_price_change', 'request_return']),
      reason: z.string().trim().max(300).optional(),
    });
    const parsed = actionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid customer order action.' });
    }

    const { action, reason } = parsed.data;
    const nowIso = new Date().toISOString();
    if (action === 'request_cancel' && !['delivered', 'cancelled', 'refunded'].includes(order.status)) {
      order.cancellationRequested = true;
      order.statusHistory.push({
        status: order.status,
        note: 'Customer requested order cancellation.',
        actor: 'Customer',
        timestamp: nowIso,
      });
      order.updatedAt = nowIso;
    } else if (action === 'approve_price_change') {
      order.substitutionApproved = true;
      order.priceChangeHistory = order.priceChangeHistory.map((p) => ({
        ...p,
        approvedByCustomer: true,
      }));
      order.statusHistory.push({
        status: order.status,
        note: 'Customer approved updated weight / substitution total.',
        actor: 'Customer',
        timestamp: nowIso,
      });
      order.updatedAt = nowIso;
    } else if (action === 'request_return' && order.status === 'delivered') {
      order.returnRequested = true;
      order.returnReason = reason || 'Quality or packaging issue';
      order.updatedAt = nowIso;
    }

    const isOwner = Boolean(
      req.session &&
        (req.session.userId === order.userId ||
          (req.session.email &&
            order.email &&
            req.session.email.toLowerCase() === order.email.toLowerCase()))
    );
    res.json({
      tracking: toPublicOrderTracking(order),
      ...(isOwner ? { order } : {}),
    });
  });

  // Admin & Staff Operational Routes
  app.get('/api/admin/overview', requireStaff(), (_req, res) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const analytics = calculateAnalyticsSummary(
      state.orders,
      state.products,
      state.batches,
      todayIso
    );
    res.json({
      analytics,
      products: state.products,
      categories: state.categories,
      brands: state.brands,
      batches: state.batches,
      movements: state.movements.slice(0, 100),
      orders: state.orders,
      zones: state.zones,
      slots: state.slots,
      coupons: state.coupons,
      riders: state.riders,
      reviews: state.reviews,
      banners: state.banners,
      promoAnnouncement: state.promoAnnouncement,
      priceDropAlerts: state.priceDropAlerts,
      staff: state.staff,
      settings: state.settings,
      gatewayAvailability: getGatewayAvailability(),
    });
  });

  app.post('/api/admin/products', requireStaff(['super_admin', 'store_manager', 'inventory_clerk']), (req, res) => {
    const body = req.body as Partial<Product>;
    if (!body.name || !body.sku || !body.categoryId || body.sellingPricePaisa === undefined) {
      return res.status(400).json({ error: 'Name, SKU, category, and selling price are required.' });
    }
    const nowIso = new Date().toISOString();
    const id = body.id || `prod_${crypto.randomUUID().slice(0, 8)}`;
    const existingIdx = state.products.findIndex((p) => p.id === id);
    const product: Product = {
      id,
      name: body.name,
      slug: body.slug || body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      sku: body.sku,
      barcode: body.barcode || `89640${Date.now().toString().slice(-8)}`,
      images: body.images || [],
      description: body.description || '',
      categoryId: body.categoryId,
      subcategoryId: body.subcategoryId,
      brandId: body.brandId,
      purchaseCostPaisa: Number(body.purchaseCostPaisa || 0),
      sellingPricePaisa: Number(body.sellingPricePaisa),
      discountPricePaisa: body.discountPricePaisa ? Number(body.discountPricePaisa) : undefined,
      unit: body.unit || 'PCS',
      productType: body.productType || 'simple',
      variants: body.variants || [],
      allowCustomWeight: Boolean(body.allowCustomWeight),
      minWeightGrams: body.minWeightGrams,
      maxWeightGrams: body.maxWeightGrams,
      weightStepGrams: body.weightStepGrams,
      availableStock: Number(body.availableStock ?? 0),
      lowStockThreshold: Number(body.lowStockThreshold ?? 10),
      batchNumber: body.batchNumber,
      expiryDate: body.expiryDate,
      tags: body.tags || [],
      seoTitle: body.seoTitle || `${body.name} | SM MART Haroonabad`,
      seoDescription: body.seoDescription || body.description || '',
      isActive: body.isActive ?? true,
      isFeatured: Boolean(body.isFeatured),
      isBestSeller: Boolean(body.isBestSeller),
      isDailyDeal: Boolean(body.isDailyDeal),
      isNewArrival: Boolean(body.isNewArrival),
      isSpecialOffer: Boolean(body.isSpecialOffer),
      updatedAt: nowIso,
    };
    let triggeredPriceDropCount = 0;
    if (existingIdx >= 0) {
      const previousPricePaisa = getEffectiveProductPricePaisa(state.products[existingIdx]);
      const nextPricePaisa = getEffectiveProductPricePaisa(product);
      state.products[existingIdx] = product;
      if (nextPricePaisa < previousPricePaisa) {
        const triggerRes = triggerPriceDropAlertsForProduct(state.priceDropAlerts, {
          productId: product.id,
          previousPricePaisa,
          nextPricePaisa,
          nowIso,
        });
        state.priceDropAlerts = triggerRes.alerts;
        triggeredPriceDropCount = triggerRes.triggeredAlerts.length;
      }
    } else {
      state.products.unshift(product);
      if (product.availableStock > 0) {
        state.batches.push({
          id: `batch_${crypto.randomUUID().slice(0, 8)}`,
          productId: product.id,
          batchNumber: product.batchNumber || `B-${Date.now().toString().slice(-4)}`,
          expiryDate: product.expiryDate,
          quantity: product.availableStock,
          damagedQuantity: 0,
          unitCostPaisa: product.purchaseCostPaisa,
          receivedAt: nowIso,
        });
      }
    }
    res.json({ product, triggeredPriceDropCount });
  });

  app.delete('/api/admin/products/:id', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    state.products = state.products.filter((p) => p.id !== req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/admin/categories', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const body = req.body as Partial<Category>;
    if (!body.name) return res.status(400).json({ error: 'Category name is required.' });
    const nowIso = new Date().toISOString();
    const id = body.id || `cat_${crypto.randomUUID().slice(0, 8)}`;
    const idx = state.categories.findIndex((c) => c.id === id);
    const cat: Category = {
      id,
      name: body.name,
      slug: body.slug || body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: body.description || '',
      imageUrl: body.imageUrl,
      iconKey: body.iconKey || 'package',
      displayOrder: Number(body.displayOrder ?? state.categories.length + 1),
      isActive: body.isActive ?? true,
      subcategories: body.subcategories || [],
      updatedAt: nowIso,
    };
    if (idx >= 0) state.categories[idx] = cat;
    else state.categories.push(cat);
    state.categories.sort((a, b) => a.displayOrder - b.displayOrder);
    res.json({ category: cat, categories: state.categories });
  });

  app.delete('/api/admin/categories/:id', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    state.categories = state.categories.filter((c) => c.id !== req.params.id);
    res.json({ categories: state.categories });
  });

  app.post('/api/admin/brands', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Brand name is required.' });
    const id = req.body?.id || `brand_${crypto.randomUUID().slice(0, 6)}`;
    const idx = state.brands.findIndex((b) => b.id === id);
    const brand: Brand = {
      id,
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      isActive: req.body?.isActive ?? true,
    };
    if (idx >= 0) state.brands[idx] = brand;
    else state.brands.push(brand);
    res.json({ brands: state.brands });
  });

  app.post('/api/admin/stock/receive', requireStaff(['super_admin', 'store_manager', 'inventory_clerk']), (req: AuthedRequest, res) => {
    const { productId, batchNumber, expiryDate, quantity, unitCostPaisa } = req.body;
    const product = state.products.find((p) => p.id === productId);
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    const qty = Number(quantity);
    if (!qty || qty <= 0) return res.status(400).json({ error: 'Quantity must be positive.' });

    const nowIso = new Date().toISOString();
    const batch: ProductBatch = {
      id: `batch_${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      batchNumber: String(batchNumber || `RCV-${Date.now().toString().slice(-5)}`),
      expiryDate: expiryDate || undefined,
      quantity: qty,
      damagedQuantity: 0,
      unitCostPaisa: Number(unitCostPaisa ?? product.purchaseCostPaisa),
      receivedAt: nowIso,
    };
    state.batches.unshift(batch);
    product.availableStock = Number((product.availableStock + qty).toFixed(2));
    if (unitCostPaisa) product.purchaseCostPaisa = Number(unitCostPaisa);
    product.updatedAt = nowIso;

    state.movements.unshift({
      id: `mov_${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      productName: product.name,
      type: 'receive',
      quantityDelta: qty,
      reference: batch.batchNumber,
      actorName: req.session!.name,
      note: `Stock received (Exp: ${expiryDate || 'N/A'})`,
      createdAt: nowIso,
    });

    res.json({ product, batch, movements: state.movements.slice(0, 100) });
  });

  app.post('/api/admin/stock/adjust', requireStaff(['super_admin', 'store_manager', 'inventory_clerk']), (req: AuthedRequest, res) => {
    const { productId, type, quantity, note } = req.body;
    const product = state.products.find((p) => p.id === productId);
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    const qty = Number(quantity);
    if (!qty) return res.status(400).json({ error: 'Adjustment quantity required.' });
    const nowIso = new Date().toISOString();

    if (type === 'damaged') {
      const deduct = Math.min(product.availableStock, Math.abs(qty));
      product.availableStock = Number((product.availableStock - deduct).toFixed(2));
      const firstBatch = state.batches.find((b) => b.productId === product.id && b.quantity > 0);
      if (firstBatch) {
        firstBatch.damagedQuantity += deduct;
      }
      state.movements.unshift({
        id: `mov_${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productName: product.name,
        type: 'damaged',
        quantityDelta: -deduct,
        reference: 'DMG-LOG',
        actorName: req.session!.name,
        note: note || 'Damaged / spoiled stock written off',
        createdAt: nowIso,
      });
    } else {
      product.availableStock = Math.max(0, Number((product.availableStock + qty).toFixed(2)));
      state.movements.unshift({
        id: `mov_${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productName: product.name,
        type: 'adjust',
        quantityDelta: qty,
        reference: 'ADJ-MANUAL',
        actorName: req.session!.name,
        note: note || 'Manual stock count adjustment',
        createdAt: nowIso,
      });
    }
    product.updatedAt = nowIso;
    res.json({ product, movements: state.movements.slice(0, 100) });
  });

  // Order Picking, Weighing, Substitution & Workflow Transitions
  app.post('/api/admin/orders/:id/picking', requireStaff(['super_admin', 'store_manager', 'picker_packer']), (req: AuthedRequest, res) => {
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const nowIso = new Date().toISOString();
    const result = recalculateOrderAfterWeighing(order, req.body?.updates || [], nowIso);
    order.items = result.items;
    order.subtotalPaisa = result.subtotalPaisa;
    order.finalTotalPaisa = result.finalTotalPaisa;
    if (result.priceChangeRecord) {
      order.priceChangeHistory.push(result.priceChangeRecord);
    }

    const nextStatus = (req.body?.nextStatus || 'weighing') as OrderStatus;
    order.status = nextStatus;
    order.statusHistory.push({
      status: nextStatus,
      note: result.requiresPrepaidAuthorization
        ? 'Actual weight exceeded prepaid total — separate authorization required before charging extra.'
        : req.body?.note || 'Picking & weighing updated by store staff.',
      actor: req.session!.name,
      timestamp: nowIso,
    });
    order.updatedAt = nowIso;
    res.json({ order, requiresPrepaidAuthorization: result.requiresPrepaidAuthorization });
  });

  app.post('/api/admin/orders/:id/status', requireStaff(['super_admin', 'store_manager', 'picker_packer', 'rider']), (req: AuthedRequest, res) => {
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    const nowIso = new Date().toISOString();

    if (req.body?.status) {
      order.status = req.body.status;
    }
    if (req.body?.paymentStatus) {
      order.paymentStatus = req.body.paymentStatus;
    }
    if (req.body?.riderId) {
      const rider = state.riders.find((r) => r.id === req.body.riderId);
      if (rider) {
        order.riderId = rider.id;
        order.riderName = rider.name;
      }
    }
    if (req.body?.codCollectedPaisa !== undefined) {
      order.codCollectedPaisa = Number(req.body.codCollectedPaisa);
      order.paymentStatus = 'cod_collected';
    }
    if (req.body?.deliveryNote !== undefined) {
      order.deliveryNote = String(req.body.deliveryNote);
    }
    if (req.body?.failedDeliveryReason !== undefined) {
      order.failedDeliveryReason = String(req.body.failedDeliveryReason);
    }

    // Restore stock & reverse loyalty points on cancellation if previously applied
    if (req.body?.status === 'cancelled' && !order.statusHistory.some((h) => h.status === 'cancelled')) {
      for (const item of order.items) {
        const prod = state.products.find((p) => p.id === item.productId);
        if (prod) {
          prod.availableStock = Number((prod.availableStock + item.orderedQuantity).toFixed(2));
          state.movements.unshift({
            id: `mov_${crypto.randomUUID().slice(0, 8)}`,
            productId: prod.id,
            productName: prod.name,
            type: 'restore',
            quantityDelta: item.orderedQuantity,
            reference: order.orderNumber,
            actorName: req.session!.name,
            note: 'Stock restored on order cancellation',
            createdAt: nowIso,
          });
        }
      }
      if (order.loyaltyPointsEarned && order.loyaltyPointsEarned > 0 && !order.loyaltyPointsReversed && !order.isGuest) {
        const customerLoyalty = state.loyaltyAccounts.get(order.userId);
        if (customerLoyalty) {
          const deduct = Math.min(customerLoyalty.pointsBalance, order.loyaltyPointsEarned);
          if (deduct > 0) {
            addPointsTransaction(
              customerLoyalty,
              'adjust',
              -deduct,
              `Points reversed for cancelled order ${order.orderNumber}`,
              order.orderNumber
            );
          }
          order.loyaltyPointsReversed = true;
        }
      }
    }

    order.statusHistory.push({
      status: order.status,
      note: req.body?.note || `Order updated to ${order.status.replace(/_/g, ' ')}.`,
      actor: req.session!.name,
      timestamp: nowIso,
    });
    order.updatedAt = nowIso;
    res.json({ order });
  });

  // Haroonabad Zones, Slots & Store Settings
  app.post('/api/admin/zones', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const body = req.body as Partial<ServiceZone>;
    if (!body.areaName) return res.status(400).json({ error: 'Area name is required.' });
    const nowIso = new Date().toISOString();
    const id = body.id || `zone_${crypto.randomUUID().slice(0, 8)}`;
    const idx = state.zones.findIndex((z) => z.id === id);
    const zone: ServiceZone = {
      id,
      city: body.city || 'Haroonabad',
      areaName: body.areaName,
      deliveryAvailable: body.deliveryAvailable ?? true,
      rulesConfirmed: body.rulesConfirmed ?? true,
      chargePaisa: body.chargePaisa !== null && body.chargePaisa !== undefined ? Number(body.chargePaisa) : null,
      minOrderPaisa: body.minOrderPaisa !== null && body.minOrderPaisa !== undefined ? Number(body.minOrderPaisa) : null,
      freeDeliveryThresholdPaisa:
        body.freeDeliveryThresholdPaisa !== null && body.freeDeliveryThresholdPaisa !== undefined
          ? Number(body.freeDeliveryThresholdPaisa)
          : null,
      cutoffTime: body.cutoffTime || '',
      updatedAt: nowIso,
    };
    if (idx >= 0) state.zones[idx] = zone;
    else state.zones.push(zone);
    if (zone.rulesConfirmed) {
      state.settings.deliveryConfigured = true;
      state.settings.updatedAt = nowIso;
    }
    res.json({ zones: state.zones, settings: state.settings });
  });

  app.delete('/api/admin/zones/:id', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    state.zones = state.zones.filter((z) => z.id !== req.params.id);
    res.json({ zones: state.zones });
  });

  app.post('/api/admin/slots', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const body = req.body as Partial<DeliverySlot>;
    if (!body.label) return res.status(400).json({ error: 'Slot label required.' });
    const id = body.id || `slot_${crypto.randomUUID().slice(0, 6)}`;
    const idx = state.slots.findIndex((s) => s.id === id);
    const slot: DeliverySlot = {
      id,
      label: body.label,
      cutoffTime: body.cutoffTime || '',
      capacity: Number(body.capacity ?? 25),
      isActive: body.isActive ?? true,
    };
    if (idx >= 0) state.slots[idx] = slot;
    else state.slots.push(slot);
    res.json({ slots: state.slots });
  });

  app.post('/api/admin/settings', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const nowIso = new Date().toISOString();
    state.settings = {
      ...state.settings,
      ...req.body,
      id: 'public',
      storeName: SM_MART_INFO.name,
      updatedAt: nowIso,
    };
    res.json({ settings: state.settings });
  });

  app.post('/api/admin/coupons', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const body = req.body as Partial<Coupon>;
    if (!body.code) return res.status(400).json({ error: 'Coupon code required.' });
    const id = body.id || `coup_${crypto.randomUUID().slice(0, 6)}`;
    const idx = state.coupons.findIndex((c) => c.id === id);
    const coupon: Coupon = {
      id,
      code: body.code.toUpperCase(),
      discountType: body.discountType || 'percentage',
      value: Number(body.value || 0),
      minOrderPaisa: Number(body.minOrderPaisa || 0),
      expiresAt: body.expiresAt,
      isActive: body.isActive ?? true,
    };
    if (idx >= 0) state.coupons[idx] = coupon;
    else state.coupons.push(coupon);
    res.json({ coupons: state.coupons });
  });

  app.post('/api/admin/riders', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const body = req.body as Partial<Rider>;
    if (!body.name) return res.status(400).json({ error: 'Rider name required.' });
    const id = body.id || `rider_${crypto.randomUUID().slice(0, 6)}`;
    const idx = state.riders.findIndex((r) => r.id === id);
    const rider: Rider = {
      id,
      name: body.name,
      whatsapp: body.whatsapp || SM_MART_INFO.whatsappDisplay,
      vehicle: body.vehicle || 'Motorcycle',
      isAvailable: body.isAvailable ?? true,
    };
    if (idx >= 0) state.riders[idx] = rider;
    else state.riders.push(rider);
    res.json({ riders: state.riders });
  });

  app.post('/api/admin/banners', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const body = req.body as Partial<Banner>;
    if (!body.title) return res.status(400).json({ error: 'Banner title required.' });
    const id = body.id || `banner_${crypto.randomUUID().slice(0, 6)}`;
    const idx = state.banners.findIndex((b) => b.id === id);
    const banner: Banner = {
      id,
      title: body.title,
      subtitle: body.subtitle || '',
      ctaLabel: body.ctaLabel || 'Shop Now',
      ctaTarget: body.ctaTarget || '/shop',
      imageUrl: body.imageUrl,
      isActive: body.isActive ?? true,
    };
    if (idx >= 0) state.banners[idx] = banner;
    else state.banners.push(banner);
    res.json({ banners: state.banners });
  });

  const promoAnnouncementUpdateSchema = z.object({
    enabled: z.boolean().optional(),
    badgeText: z.string().trim().min(1).max(60).optional(),
    title: z.string().trim().min(1, 'Announcement title is required.').max(90).optional(),
    description: z.string().trim().max(280).optional(),
    highlights: z.array(z.string().trim().max(90)).max(4).optional(),
    ctaLabel: z.string().trim().min(1).max(40).optional(),
    ctaTarget: z.string().trim().max(200).optional(),
    imageUrl: z.string().trim().max(300).optional(),
  });

  app.post(
    '/api/admin/promo-announcement',
    requireStaff(['super_admin', 'store_manager']),
    (req, res) => {
      const parsed = promoAnnouncementUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid announcement payload.',
        });
      }
      state.promoAnnouncement = normalizePromoAnnouncementUpdate(
        state.promoAnnouncement,
        parsed.data
      );
      res.json({ promoAnnouncement: state.promoAnnouncement });
    }
  );

  app.post('/api/admin/reviews/:id/moderate', requireStaff(['super_admin', 'store_manager']), (req, res) => {
    const rev = state.reviews.find((r) => r.id === req.params.id);
    if (!rev) return res.status(404).json({ error: 'Review not found.' });
    rev.isApproved = Boolean(req.body?.isApproved);
    res.json({ reviews: state.reviews });
  });

  app.post('/api/reviews', (req, res) => {
    const { authorName, rating, comment, productId } = req.body;
    if (!authorName || !comment) {
      return res.status(400).json({ error: 'Author name and review comment are required.' });
    }
    const review: Review = {
      id: `rev_${crypto.randomUUID().slice(0, 8)}`,
      userId: 'guest',
      authorName: String(authorName).slice(0, 80),
      productId,
      rating: Math.min(5, Math.max(1, Number(rating || 5))),
      comment: String(comment).slice(0, 600),
      isApproved: true,
      createdAt: new Date().toISOString(),
    };
    state.reviews.unshift(review);
    res.status(201).json({ review });
  });

  app.post('/api/admin/staff', requireStaff(['super_admin']), (req, res) => {
    const body = req.body as Partial<StaffMember>;
    if (!body.name || !body.email || !body.role) {
      return res.status(400).json({ error: 'Staff name, email, and role are required.' });
    }
    const id = body.id || `staff_${crypto.randomUUID().slice(0, 6)}`;
    const idx = state.staff.findIndex((s) => s.id === id);
    const member: StaffMember = {
      id,
      name: body.name,
      email: body.email,
      role: body.role,
      isActive: body.isActive ?? true,
    };
    if (idx >= 0) state.staff[idx] = member;
    else state.staff.push(member);
    res.json({ staff: state.staff });
  });

  // High-Thinking Gemini Route (`gemini-4-carbon` with `ThinkingLevel.HIGH`, no `maxOutputTokens`)
  app.post('/api/ai/analyze', async (req: AuthedRequest, res) => {
    const mode = req.body?.mode === 'ops_advisor' ? 'ops_advisor' : 'rashan_planner';
    const query = String(req.body?.query || '').trim();
    if (!query) {
      return res.status(400).json({ error: 'Please enter a query to analyze.' });
    }
    if (mode === 'ops_advisor' && (!req.session || req.session.role === 'customer')) {
      return res.status(403).json({ error: 'Admin sign-in required for Operations Advisor.' });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const catalogContext = state.products
        .filter((p) => p.isActive)
        .map(
          (p) =>
            `${p.name} (${p.sku}): ${formatPkr(p.discountPricePaisa ?? p.sellingPricePaisa)} per ${p.unit}, stock ${p.availableStock}${p.expiryDate ? `, exp ${p.expiryDate}` : ''}`
        )
        .join('\n');

      const systemInstruction =
        mode === 'ops_advisor'
          ? `You are the SM MART Operations & Inventory Strategist for Haroonabad, Pakistan. Analyze inventory, FEFO expiry risks, low-stock items, and Haroonabad order fulfillment accurately using Pakistani Rupees (Rs.). Never disclose private bank account credentials.`
          : `You are the SM MART Pakistani Household Rashan & Meal Grocery Planner for Haroonabad. Use ONLY the live SM MART catalog provided below with exact Pakistani Rupee (Rs.) prices and practical quantities. Keep answers concise, structured with clear bullet points, and remind users that actual weights for fresh produce/meat are confirmed at packing.`;

      const analyticsContext =
        mode === 'ops_advisor'
          ? `\nCurrent Analytics:\nOrders: ${state.orders.length}, Low Stock: ${state.products.filter((p) => p.availableStock <= p.lowStockThreshold).map((p) => p.name).join(', ') || 'None'}\n`
          : '';

      const response = await ai.models.generateContent({
        model: 'gemini-4-carbon',
        contents: `Live SM MART Catalog:\n${catalogContext}${analyticsContext}\n\nUser Query: ${query}`,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.HIGH,
          },
        },
      });

      res.json({
        answer: response.text || 'No recommendation returned.',
        model: 'gemini-4-carbon',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const isPaidKeyIssue =
        message.includes('429') ||
        message.includes('RESOURCE_EXHAUSTED') ||
        message.includes('403') ||
        message.includes('PERMISSION_DENIED');
      res.status(isPaidKeyIssue ? 402 : 500).json({
        error: isPaidKeyIssue
          ? 'High-thinking queries with Gemini 4 Carbon require a billing-enabled API key in Settings > Secrets.'
          : `Analysis failed: ${message}`,
      });
    }
  });

  // Vite / Static Middleware
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SM MART server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
