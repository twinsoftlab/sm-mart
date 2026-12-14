import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { dbQuery } from './db.ts';
import { cloneRolePermissions, DEFAULT_ROLE_PERMISSIONS, hasPermission } from '../lib/rbac.ts';
import { RbacAction, RbacModuleId, RolePermissionsMap, StaffRole } from '../lib/types.ts';

export const SESSION_COOKIE_NAME = 'smmart_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    console.warn(
      '[SM MART Security] SESSION_SECRET is missing or shorter than 16 chars in production. Set SESSION_SECRET in Vercel Environment Variables!'
    );
  }
  return EPHEMERAL_DEV_SECRET;
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: 'customer' | StaffRole;
  exp: number;
}

export interface AuthedRequest extends Request {
  session?: SessionPayload;
  authSource?: 'cookie' | 'bearer';
}

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  if (!hash || !salt) return false;
  try {
    const candidate = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(hash, 'hex');
    if (candidate.length !== stored.length) return false;
    return crypto.timingSafeEqual(candidate, stored);
  } catch {
    return false;
  }
}

export function timingSafeCompareText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function signToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createScopedToken(purpose: string, subject: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${purpose}:${subject}`)
    .digest('base64url');
}

export function verifyScopedToken(purpose: string, subject: string, candidate?: string): boolean {
  if (!candidate || typeof candidate !== 'string') return false;
  const expected = createScopedToken(purpose, subject);
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const out: Record<string, string> = {};
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    req.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' ||
    process.env.NODE_ENV === 'production';

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' ||
    process.env.NODE_ENV === 'production';

  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: 'lax',
    path: '/',
  });
}

export function attachSession(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifyToken(token);
    if (verified) {
      req.session = verified;
      req.authSource = 'bearer';
      return next();
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const verified = verifyToken(cookieToken);
    if (verified) {
      req.session = verified;
      req.authSource = 'cookie';
    }
  }
  next();
}

export function verifyCsrfForCookieAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  if (req.authSource !== 'cookie') {
    return next();
  }

  const origin = req.get('origin');
  const host = req.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return res.status(403).json({ error: 'Cross-origin state-changing request blocked.' });
      }
    } catch {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.session) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  next();
}

export function requireStaff(roles?: StaffRole[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.session || req.session.role === 'customer') {
      return res.status(403).json({ error: 'Staff or Administrator permission required.' });
    }
    if (req.session.userId === 'smmart_store_owner') {
      try {
        const owner = await dbQuery<{ value: { active?: boolean } }>(
          "SELECT value FROM admin_config WHERE key = 'store_owner' LIMIT 1"
        );
        if (!owner.rows[0]?.value || owner.rows[0].value.active === false) {
          return res.status(403).json({ error: 'Store Owner access has been suspended by Twinsoftlab Platform Admin.' });
        }
      } catch (err) {
        return next(err);
      }
    }
    if (roles && !roles.includes(req.session.role as StaffRole) && req.session.role !== 'super_admin') {
      return res.status(403).json({ error: 'Insufficient role permission for this action.' });
    }
    next();
  };
}

export async function loadRolePermissionsMap(): Promise<RolePermissionsMap> {
  const base = cloneRolePermissions(DEFAULT_ROLE_PERMISSIONS);
  try {
    const res = await dbQuery<{ role: StaffRole; permissions: RolePermissionsMap[StaffRole] }>(
      'SELECT role, permissions FROM role_permissions'
    );
    for (const row of res.rows) {
      if (row.role in base && row.permissions) {
        base[row.role] = row.permissions;
      }
    }
  } catch {
    // Fallback to defaults if table not yet queried
  }
  return base;
}

export function requirePermission(module: RbacModuleId, action: RbacAction) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.session || req.session.role === 'customer') {
      return res.status(403).json({ error: 'Staff or Administrator permission required.' });
    }
    try {
      const perms = await loadRolePermissionsMap();
      if (!hasPermission(req.session.role as StaffRole, perms, module, action)) {
        return res.status(403).json({
          error: `Role "${req.session.role.replace(/_/g, ' ')}" does not have permission to ${action.replace(/_/g, ' ')} in ${module}.`,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

const MAX_LOGIN_ATTEMPTS = 8;
const RATE_WINDOW_MS = 15 * 60 * 1000;

export function getClientIp(req: Request): string {
  const forwarded = req.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export async function checkLoginRateLimit(rateKey: string): Promise<{
  allowed: boolean;
  retryAfterSeconds?: number;
}> {
  try {
    const res = await dbQuery<{
      attempts: number;
      first_attempt_at: Date;
      blocked_until: Date | null;
    }>(
      'SELECT attempts, first_attempt_at, blocked_until FROM auth_rate_limits WHERE rate_key = $1',
      [rateKey]
    );
    const row = res.rows[0];
    if (!row) return { allowed: true };

    const now = Date.now();
    if (row.blocked_until && row.blocked_until.getTime() > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((row.blocked_until.getTime() - now) / 1000),
      };
    }
    if (now - row.first_attempt_at.getTime() > RATE_WINDOW_MS) {
      await dbQuery('DELETE FROM auth_rate_limits WHERE rate_key = $1', [rateKey]);
      return { allowed: true };
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export async function recordFailedLogin(rateKey: string): Promise<void> {
  try {
    const res = await dbQuery<{ attempts: number; first_attempt_at: Date }>(
      'SELECT attempts, first_attempt_at FROM auth_rate_limits WHERE rate_key = $1',
      [rateKey]
    );
    const now = new Date();
    const row = res.rows[0];
    if (!row || now.getTime() - row.first_attempt_at.getTime() > RATE_WINDOW_MS) {
      await dbQuery(
        `INSERT INTO auth_rate_limits (rate_key, attempts, first_attempt_at, blocked_until)
         VALUES ($1, 1, $2, NULL)
         ON CONFLICT (rate_key) DO UPDATE SET attempts = 1, first_attempt_at = $2, blocked_until = NULL`,
        [rateKey, now]
      );
      return;
    }
    const nextAttempts = row.attempts + 1;
    const blockedUntil =
      nextAttempts >= MAX_LOGIN_ATTEMPTS ? new Date(now.getTime() + RATE_WINDOW_MS) : null;
    await dbQuery(
      `UPDATE auth_rate_limits SET attempts = $2, blocked_until = $3 WHERE rate_key = $1`,
      [rateKey, nextAttempts, blockedUntil]
    );
  } catch {
    // Non-fatal
  }
}

export async function clearLoginRateLimit(rateKey: string): Promise<void> {
  try {
    await dbQuery('DELETE FROM auth_rate_limits WHERE rate_key = $1', [rateKey]);
  } catch {
    // Non-fatal
  }
}

export async function writeAuditLog(params: {
  actorId: string;
  actorEmail?: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await dbQuery(
      `INSERT INTO audit_logs (
        id, actor_id, actor_email, actor_role, action, entity_type, entity_id, details, ip_address
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
      [
        `aud_${crypto.randomUUID().slice(0, 12)}`,
        params.actorId,
        params.actorEmail || '',
        params.actorRole,
        params.action,
        params.entityType,
        params.entityId ?? null,
        JSON.stringify(params.details || {}),
        params.ipAddress ?? null,
      ]
    );
  } catch (err) {
    console.warn('[SM MART Audit] Failed to write audit log:', err);
  }
}
