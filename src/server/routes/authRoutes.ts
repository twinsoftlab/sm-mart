import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { z } from 'zod';
import {
  AuthedRequest,
  checkLoginRateLimit,
  clearLoginRateLimit,
  clearSessionCookie,
  getClientIp,
  hashPassword,
  recordFailedLogin,
  setSessionCookie,
  signToken,
  timingSafeCompareText,
  verifyPassword,
  writeAuditLog,
} from '../security.ts';
import {
  createUser,
  findStaffByEmailWithPasscode,
  findUserByEmail,
  findUserByFirebaseUid,
  findUserById,
  getClaimedAdminHash,
  getOrCreateLoyaltyAccount,
  setClaimedAdminHash,
} from '../repositories/userRepo.ts';
import { StaffRole } from '../../lib/types.ts';
import { dbQuery } from '../db.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let firebaseCertCache: { certs: Record<string, string>; expiresAt: number } | null = null;
const FIREBASE_PROJECT_ID = (() => {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, '../../../firebase-applet-config.json'), 'utf8');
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

type PlatformOwnerConfig = { email: string; name: string; hash: string; salt: string };

async function getPlatformOwnerConfig(): Promise<PlatformOwnerConfig | null> {
  const result = await dbQuery<{ value: PlatformOwnerConfig }>(
    "SELECT value FROM admin_config WHERE key = 'platform_owner' LIMIT 1"
  );
  return result.rows[0]?.value || null;
}

export function createAuthRouter(): Router {
  const router = Router();

  router.get('/me', async (req: AuthedRequest, res, next) => {
    try {
      if (!req.session) {
        return res.json({ user: null });
      }
      if (req.session.userId === 'smmart_store_owner') {
        const owner = await getStoreOwnerConfig();
        if (!owner || owner.active === false) {
          clearSessionCookie(req, res);
          return res.json({ user: null });
        }
      }
      const user = await findUserById(req.session.userId);
      const loyalty =
        req.session.role === 'customer'
          ? await getOrCreateLoyaltyAccount(req.session.userId)
          : null;
      const restoredUser = {
        id: req.session.userId,
        name: user?.name || req.session.name,
        email: user?.email || req.session.email,
        whatsapp: user?.whatsapp || '',
        role: req.session.role,
        isFirebaseUser: user?.authProvider === 'google',
      };
      // Re-issue the in-memory API token from the authenticated HTTP-only cookie.
      // This keeps admin tools working after a full page reload without asking for a password again.
      const token = signToken({
        userId: restoredUser.id,
        email: restoredUser.email,
        name: restoredUser.name,
        role: restoredUser.role,
      });
      setSessionCookie(req, res, token);
      return res.json({ token, user: restoredUser, loyalty });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.get('/platform/status', async (_req, res, next) => {
    try {
      const owner = await getPlatformOwnerConfig();
      res.json({ requiresInitialClaim: !owner, ownerEmail: owner?.email || 'twinsoftlab@gmail.com' });
    } catch (err) {
      next(err);
    }
  });

  router.post('/platform/setup', async (req, res, next) => {
    try {
      const schema = z.object({
        bootstrapPasscode: z.string().min(6).max(128),
        passcode: z.string().min(10, 'Use at least 10 characters for the platform passcode.').max(128),
        email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid platform setup details.' });
      }
      const existing = await getPlatformOwnerConfig();
      if (existing) return res.status(409).json({ error: 'Twinsoftlab platform owner is already configured.' });

      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      const claimed = await getClaimedAdminHash();
      const bootstrapValid = envPasscode
        ? timingSafeCompareText(parsed.data.bootstrapPasscode, envPasscode)
        : Boolean(claimed && verifyPassword(parsed.data.bootstrapPasscode, claimed.hash, claimed.salt));
      if (!bootstrapValid) {
        return res.status(401).json({ error: 'Existing administrator passcode is incorrect. Platform owner setup was not changed.' });
      }
      if (parsed.data.email !== 'twinsoftlab@gmail.com') {
        return res.status(400).json({ error: 'Use the authorized Twinsoftlab company email address.' });
      }

      const { hash, salt } = hashPassword(parsed.data.passcode);
      const owner: PlatformOwnerConfig = {
        email: parsed.data.email,
        name: 'Twinsoftlab Platform Admin',
        hash,
        salt,
      };
      await dbQuery(
        "INSERT INTO admin_config (key, value, updated_at) VALUES ('platform_owner', $1::jsonb, NOW()) ON CONFLICT (key) DO NOTHING",
        [JSON.stringify(owner)]
      );
      const saved = await getPlatformOwnerConfig();
      if (!saved) return res.status(500).json({ error: 'Platform owner setup could not be saved. Please retry.' });

      const token = signToken({
        userId: 'twinsoftlab_platform_owner',
        email: saved.email,
        name: saved.name,
        role: 'super_admin',
      });
      setSessionCookie(req, res, token);
      await writeAuditLog({
        actorId: 'twinsoftlab_platform_owner',
        actorEmail: saved.email,
        actorRole: 'super_admin',
        action: 'platform_owner_initial_setup',
        entityType: 'platform_admin',
        entityId: 'twinsoftlab_platform_owner',
        ipAddress: getClientIp(req),
      });
      return res.json({
        token,
        user: { id: 'twinsoftlab_platform_owner', name: saved.name, email: saved.email, role: 'super_admin' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/platform/login', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rateKey = `platform_login:${ip}`;
      const rateCheck = await checkLoginRateLimit(rateKey);
      if (!rateCheck.allowed) {
        return res.status(429).json({ error: `Too many failed attempts. Try again in ${Math.ceil((rateCheck.retryAfterSeconds || 900) / 60)} minute(s).` });
      }
      const schema = z.object({
        email: z.string().trim().email().max(180).transform((v) => v.toLowerCase()),
        passcode: z.string().min(1).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Enter your Twinsoftlab email and platform passcode.' });

      const owner = await getPlatformOwnerConfig();
      if (!owner || parsed.data.email !== owner.email || !verifyPassword(parsed.data.passcode, owner.hash, owner.salt)) {
        await recordFailedLogin(rateKey);
        return res.status(401).json({ error: 'Invalid Twinsoftlab platform credentials.' });
      }
      await clearLoginRateLimit(rateKey);
      const token = signToken({
        userId: 'twinsoftlab_platform_owner',
        email: owner.email,
        name: owner.name,
        role: 'super_admin',
      });
      setSessionCookie(req, res, token);
      await writeAuditLog({
        actorId: 'twinsoftlab_platform_owner',
        actorEmail: owner.email,
        actorRole: 'super_admin',
        action: 'platform_admin_login',
        entityType: 'platform_admin',
        entityId: 'twinsoftlab_platform_owner',
        ipAddress: ip,
      });
      return res.json({
        token,
        user: { id: 'twinsoftlab_platform_owner', name: owner.name, email: owner.email, role: 'super_admin' },
      });
    } catch (err) {
      next(err);
    }
  });

  type StoreOwnerConfig = { username: string; name: string; hash: string; salt: string; active: boolean };

  async function getStoreOwnerConfig(): Promise<StoreOwnerConfig | null> {
    const result = await dbQuery<{ value: StoreOwnerConfig }>(
      "SELECT value FROM admin_config WHERE key = 'store_owner' LIMIT 1"
    );
    return result.rows[0]?.value || null;
  }

  router.get('/store/status', async (_req, res, next) => {
    try {
      const owner = await getStoreOwnerConfig();
      res.json({ requiresInitialSetup: !owner, username: owner?.username || 'storeowner', active: owner?.active !== false });
    } catch (err) { next(err); }
  });

  // Only the authenticated Twinsoftlab platform owner can provision the Store Owner account.
  router.post('/store/setup', async (req: AuthedRequest, res, next) => {
    try {
      if (!req.session || req.session.role !== 'super_admin' || req.session.userId !== 'twinsoftlab_platform_owner') {
        return res.status(403).json({ error: 'Sign in to the Twinsoftlab Platform Admin portal first to create the Store Owner account.' });
      }
      const schema = z.object({
        username: z.string().trim().min(4).max(32).regex(/^[a-zA-Z0-9._-]+$/),
        passcode: z.string().min(10).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid username and password (10 characters minimum).' });
      const existing = await getStoreOwnerConfig();
      if (existing) return res.status(409).json({ error: 'Store Owner account is already configured. Ask the platform owner to reset it.' });
      const { hash, salt } = hashPassword(parsed.data.passcode);
      const owner: StoreOwnerConfig = { username: parsed.data.username.toLowerCase(), name: 'SM MART Store Owner', hash, salt, active: true };
      await dbQuery(
        "INSERT INTO admin_config (key, value, updated_at) VALUES ('store_owner', $1::jsonb, NOW()) ON CONFLICT (key) DO NOTHING",
        [JSON.stringify(owner)]
      );
      const saved = await getStoreOwnerConfig();
      if (!saved) return res.status(500).json({ error: 'Store Owner account could not be saved.' });
      await writeAuditLog({ actorId: req.session.userId, actorEmail: req.session.email, actorRole: 'super_admin', action: 'store_owner_initial_setup', entityType: 'store_owner', entityId: saved.username, ipAddress: getClientIp(req) });
      return res.json({ ok: true, username: saved.username });
    } catch (err) { next(err); }
  });

  // Platform owner can suspend or restore Store Owner access without deleting store data.
  router.post('/store/access', async (req: AuthedRequest, res, next) => {
    try {
      if (!req.session || req.session.role !== 'super_admin' || req.session.userId !== 'twinsoftlab_platform_owner') {
        return res.status(403).json({ error: 'Only Twinsoftlab Platform Admin can change Store Owner access.' });
      }
      const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Choose a valid Store Owner access state.' });
      const owner = await getStoreOwnerConfig();
      if (!owner) return res.status(404).json({ error: 'Store Owner account has not been created yet.' });
      const updated = { ...owner, active: parsed.data.active };
      await dbQuery(
        "UPDATE admin_config SET value = $1::jsonb, updated_at = NOW() WHERE key = 'store_owner'",
        [JSON.stringify(updated)]
      );
      await writeAuditLog({
        actorId: req.session.userId,
        actorEmail: req.session.email,
        actorRole: 'super_admin',
        action: parsed.data.active ? 'store_owner_access_restored' : 'store_reclaimed_from_owner',
        entityType: 'store_owner',
        entityId: owner.username,
        details: { active: parsed.data.active },
        ipAddress: getClientIp(req),
      });
      return res.json({ ok: true, active: parsed.data.active, message: parsed.data.active ? 'Store Owner access restored.' : 'Store reclaimed. Store Owner access has been suspended.' });
    } catch (err) { next(err); }
  });

  router.post('/store/login', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rateKey = `store_owner_login:${ip}`;
      const rateCheck = await checkLoginRateLimit(rateKey);
      if (!rateCheck.allowed) return res.status(429).json({ error: `Too many failed attempts. Try again in ${Math.ceil((rateCheck.retryAfterSeconds || 900) / 60)} minute(s).` });
      const schema = z.object({ username: z.string().trim().min(1).max(32), passcode: z.string().min(1).max(128) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Enter your Store Owner username and password.' });
      const owner = await getStoreOwnerConfig();
      if (!owner || !owner.active || parsed.data.username.toLowerCase() !== owner.username || !verifyPassword(parsed.data.passcode, owner.hash, owner.salt)) {
        await recordFailedLogin(rateKey);
        return res.status(401).json({ error: 'Invalid Store Owner username or password.' });
      }
      await clearLoginRateLimit(rateKey);
      const token = signToken({ userId: 'smmart_store_owner', email: '', name: owner.name, role: 'store_manager' });
      setSessionCookie(req, res, token);
      await writeAuditLog({ actorId: 'smmart_store_owner', actorRole: 'store_manager', action: 'store_owner_login', entityType: 'store_owner', entityId: owner.username, ipAddress: ip });
      return res.json({ token, user: { id: 'smmart_store_owner', name: owner.name, email: '', role: 'store_manager' } });
    } catch (err) { next(err); }
  });

  router.get('/admin/status', async (_req, res, next) => {
    try {
      const envPasscodeSet = Boolean(
        process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
      );
      const claimed = await getClaimedAdminHash();
      res.json({
        requiresInitialClaim: !envPasscodeSet && !claimed,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/setup', async (req, res, next) => {
    try {
      const envPasscodeSet = Boolean(
        process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
      );
      const claimed = await getClaimedAdminHash();
      if (envPasscodeSet || claimed) {
        return res.status(409).json({ error: 'Admin access is already configured.' });
      }
      const schema = z.object({
        passcode: z.string().trim().min(6, 'Admin passcode must be at least 6 characters.').max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Admin passcode must be at least 6 characters.',
        });
      }
      const { hash, salt } = hashPassword(parsed.data.passcode);
      await setClaimedAdminHash(hash, salt);

      const token = signToken({
        userId: 'admin_owner',
        email: 'ranamuhammadhamid8@gmail.com',
        name: 'SM MART Admin',
        role: 'super_admin',
      });
      setSessionCookie(req, res, token);
      await writeAuditLog({
        actorId: 'admin_owner',
        actorEmail: 'ranamuhammadhamid8@gmail.com',
        actorRole: 'super_admin',
        action: 'admin_initial_setup',
        entityType: 'admin_config',
        ipAddress: getClientIp(req),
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/login', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rateKey = `admin_login:${ip}`;
      const rateCheck = await checkLoginRateLimit(rateKey);
      if (!rateCheck.allowed) {
        return res.status(429).json({
          error: `Too many failed login attempts. Try again in ${Math.ceil(
            (rateCheck.retryAfterSeconds || 900) / 60
          )} minute(s).`,
        });
      }

      const schema = z.object({
        passcode: z.string().trim().min(1).max(128),
        email: z.string().trim().email().max(180).optional().or(z.literal('')),
        role: z
          .enum(['super_admin', 'store_manager', 'inventory_clerk', 'picker_packer', 'rider'])
          .optional()
          .default('super_admin'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid admin login request.' });
      }
      if (parsed.data.role === 'super_admin' && await getPlatformOwnerConfig()) {
        return res.status(403).json({ error: 'Use the private Twinsoftlab Platform Admin login.' });
      }
      const passcode = parsed.data.passcode;
      const requestedEmail = parsed.data.email?.trim().toLowerCase();
      let safeRole: StaffRole = parsed.data.role;
      let staffId = `staff_${safeRole}`;
      let staffName = safeRole === 'rider' ? 'Haroonabad Rider' : 'SM MART Admin';
      let staffEmail = 'ranamuhammadhamid8@gmail.com';

      const matchedStaff = requestedEmail
        ? await findStaffByEmailWithPasscode(requestedEmail)
        : null;

      if (matchedStaff) {
        if (
          matchedStaff.passcode_hash &&
          matchedStaff.passcode_salt &&
          verifyPassword(passcode, matchedStaff.passcode_hash, matchedStaff.passcode_salt)
        ) {
          await clearLoginRateLimit(rateKey);
          const token = signToken({
            userId: matchedStaff.id,
            email: matchedStaff.email,
            name: matchedStaff.name,
            role: matchedStaff.role,
          });
          setSessionCookie(req, res, token);
          await writeAuditLog({
            actorId: matchedStaff.id,
            actorEmail: matchedStaff.email,
            actorRole: matchedStaff.role,
            action: 'staff_login',
            entityType: 'staff',
            entityId: matchedStaff.id,
            ipAddress: ip,
          });
          return res.json({
            token,
            user: {
              id: matchedStaff.id,
              name: matchedStaff.name,
              email: matchedStaff.email,
              role: matchedStaff.role,
            },
          });
        }
        await recordFailedLogin(rateKey);
        return res.status(401).json({ error: 'Invalid personal staff passcode.' });
      }

      if (!matchedStaff && parsed.data.role !== 'super_admin') {
        await recordFailedLogin(rateKey);
        return res.status(401).json({ error: 'Store staff must sign in with their registered email and personal passcode.' });
      }

      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      const claimed = await getClaimedAdminHash();

      if (envPasscode) {
        if (!timingSafeCompareText(passcode, envPasscode)) {
          await recordFailedLogin(rateKey);
          return res.status(401).json({ error: 'Invalid admin passcode.' });
        }
      } else if (claimed) {
        if (!verifyPassword(passcode, claimed.hash, claimed.salt)) {
          await recordFailedLogin(rateKey);
          return res.status(401).json({ error: 'Invalid admin passcode.' });
        }
      } else {
        return res.status(400).json({ error: 'Please complete first-time admin setup first.' });
      }

      if (matchedStaff) {
        safeRole = matchedStaff.role;
        staffId = matchedStaff.id;
        staffName = matchedStaff.name;
        staffEmail = matchedStaff.email;
      }

      await clearLoginRateLimit(rateKey);
      const token = signToken({
        userId: staffId,
        email: staffEmail,
        name: staffName,
        role: safeRole,
      });
      setSessionCookie(req, res, token);
      await writeAuditLog({
        actorId: staffId,
        actorEmail: staffEmail,
        actorRole: safeRole,
        action: 'admin_login',
        entityType: 'staff',
        entityId: staffId,
        ipAddress: ip,
      });

      res.json({
        token,
        user: {
          id: staffId,
          name: staffName,
          email: staffEmail,
          role: safeRole,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/register', async (req, res, next) => {
    try {
      const schema = z.object({
        name: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(180),
        whatsapp: z.string().trim().min(7).max(30),
        password: z.string().min(6).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please complete all registration fields validly.' });
      }
      const emailLower = parsed.data.email.toLowerCase();
      const existing = await findUserByEmail(emailLower);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      const { hash, salt } = hashPassword(parsed.data.password);
      const user = await createUser({
        id: `cust_${crypto.randomUUID().slice(0, 8)}`,
        name: parsed.data.name,
        email: emailLower,
        whatsapp: parsed.data.whatsapp,
        passwordHash: hash,
        salt,
        role: 'customer',
        authProvider: 'local',
      });
      const loyalty = await getOrCreateLoyaltyAccount(user.id);
      const token = signToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: 'customer',
      });
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          whatsapp: user.whatsapp,
          role: 'customer',
        },
        loyalty,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const schema = z.object({
        email: z.string().trim().email().max(180),
        password: z.string().min(1).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a valid email and password.' });
      }
      const emailLower = parsed.data.email.toLowerCase();
      const rateKey = `cust_login:${ip}:${emailLower}`;
      const rateCheck = await checkLoginRateLimit(rateKey);
      if (!rateCheck.allowed) {
        return res.status(429).json({
          error: `Too many failed login attempts. Try again in ${Math.ceil(
            (rateCheck.retryAfterSeconds || 900) / 60
          )} minute(s).`,
        });
      }

      const user = await findUserByEmail(emailLower);
      if (!user || !verifyPassword(parsed.data.password, user.passwordHash, user.salt)) {
        await recordFailedLogin(rateKey);
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      await clearLoginRateLimit(rateKey);
      const token = signToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      });
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          whatsapp: user.whatsapp,
          role: user.role,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/firebase-session', async (req, res, next) => {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      return res.status(400).json({ error: 'Firebase ID token is required.' });
    }
    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const isAdminEmail =
        claims.email === 'ranamuhammadhamid8@gmail.com' && claims.emailVerified;
      const role: 'customer' | StaffRole = isAdminEmail ? 'super_admin' : 'customer';

      let user = await findUserByFirebaseUid(claims.sub);
      if (!user && claims.email) {
        user = await findUserByEmail(claims.email);
      }
      if (!user) {
        user = await createUser({
          id: claims.sub,
          name: claims.name,
          email: claims.email || `${claims.sub}@google.local`,
          role,
          authProvider: 'google',
          firebaseUid: claims.sub,
        });
      }

      const loyalty = await getOrCreateLoyaltyAccount(user.id);
      const token = signToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role,
      });
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          whatsapp: user.whatsapp,
          role,
          isFirebaseUser: true,
        },
        loyalty,
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('Firebase')) {
        return res.status(401).json({ error: 'Unable to verify Google Sign-In session.' });
      }
      next(err);
    }
  });

  router.post('/forgot-password', (req, res) => {
    const schema = z.object({
      email: z.string().trim().email('Enter a valid email address.').max(180),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    res.json({
      ok: true,
      message:
        'If an account exists for that email, contact SM MART support on WhatsApp (0334-8472472) or sign in with Google to recover access.',
    });
  });

  return router;
}
