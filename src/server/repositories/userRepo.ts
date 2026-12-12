import crypto from 'node:crypto';
import { dbQuery, withTransaction } from '../db.ts';
import {
  LOYALTY_DAILY_CHECKIN_POINTS,
  LOYALTY_PROFILE_BONUS_POINTS,
  LOYALTY_WELCOME_POINTS,
  validatePointsRedemption,
} from '../../lib/loyalty.ts';
import {
  Coupon,
  CustomerAddress,
  CustomerNotification,
  LoyaltyAccount,
  LoyaltyTransactionType,
  LoyaltyVoucher,
  RolePermissionsMap,
  StaffMember,
  StaffRole,
} from '../../lib/types.ts';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  passwordHash: string;
  salt: string;
  role: 'customer' | StaffRole;
  authProvider: string;
  firebaseUid?: string;
  createdAt: string;
}

export interface ContactRequestRecord {
  id: string;
  userId?: string;
  name: string;
  whatsapp: string;
  email: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function mapUserRow(r: {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  password_hash: string;
  password_salt: string;
  role: 'customer' | StaffRole;
  auth_provider: string;
  firebase_uid: string | null;
  created_at: Date;
}): StoredUser {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    whatsapp: r.whatsapp || '',
    passwordHash: r.password_hash,
    salt: r.password_salt,
    role: r.role,
    authProvider: r.auth_provider,
    firebaseUid: r.firebase_uid ?? undefined,
    createdAt: toIso(r.created_at),
  };
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const res = await dbQuery<{
    id: string;
    name: string;
    email: string;
    whatsapp: string;
    password_hash: string;
    password_salt: string;
    role: 'customer' | StaffRole;
    auth_provider: string;
    firebase_uid: string | null;
    created_at: Date;
  }>('SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1', [email.trim().toLowerCase()]);
  return res.rows[0] ? mapUserRow(res.rows[0]) : null;
}

export async function findUserById(userId: string): Promise<StoredUser | null> {
  const res = await dbQuery<{
    id: string;
    name: string;
    email: string;
    whatsapp: string;
    password_hash: string;
    password_salt: string;
    role: 'customer' | StaffRole;
    auth_provider: string;
    firebase_uid: string | null;
    created_at: Date;
  }>('SELECT * FROM users WHERE id = $1 LIMIT 1', [userId]);
  return res.rows[0] ? mapUserRow(res.rows[0]) : null;
}

export async function findUserByFirebaseUid(firebaseUid: string): Promise<StoredUser | null> {
  const res = await dbQuery<{
    id: string;
    name: string;
    email: string;
    whatsapp: string;
    password_hash: string;
    password_salt: string;
    role: 'customer' | StaffRole;
    auth_provider: string;
    firebase_uid: string | null;
    created_at: Date;
  }>('SELECT * FROM users WHERE firebase_uid = $1 LIMIT 1', [firebaseUid]);
  return res.rows[0] ? mapUserRow(res.rows[0]) : null;
}

export async function createUser(user: {
  id: string;
  name: string;
  email: string;
  whatsapp?: string;
  passwordHash?: string;
  salt?: string;
  role: 'customer' | StaffRole;
  authProvider?: string;
  firebaseUid?: string;
}): Promise<StoredUser> {
  const nowIso = new Date().toISOString();
  await dbQuery(
    `INSERT INTO users (
      id, name, email, whatsapp, password_hash, password_salt, role, auth_provider, firebase_uid, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)`,
    [
      user.id,
      user.name,
      user.email.trim().toLowerCase(),
      user.whatsapp || '',
      user.passwordHash || '',
      user.salt || '',
      user.role,
      user.authProvider || 'local',
      user.firebaseUid ?? null,
      nowIso,
    ]
  );
  return (await findUserById(user.id))!;
}

export async function updateUserProfileRecord(
  userId: string,
  name: string,
  whatsapp?: string
): Promise<StoredUser | null> {
  if (whatsapp !== undefined && whatsapp.trim().length > 0) {
    await dbQuery(
      'UPDATE users SET name = $2, whatsapp = $3, updated_at = NOW() WHERE id = $1',
      [userId, name, whatsapp.trim()]
    );
  } else {
    await dbQuery('UPDATE users SET name = $2, updated_at = NOW() WHERE id = $1', [userId, name]);
  }
  return findUserById(userId);
}

export async function listCustomersSummary() {
  const res = await dbQuery<{
    id: string;
    name: string;
    email: string;
    whatsapp: string;
    created_at: Date;
    points_balance: number | null;
    order_count: string;
    total_spent_paisa: string;
  }>(
    `SELECT u.id, u.name, u.email, u.whatsapp, u.created_at,
            la.points_balance,
            COUNT(o.id)::text AS order_count,
            COALESCE(SUM(o.final_total_paisa), 0)::text AS total_spent_paisa
     FROM users u
     LEFT JOIN loyalty_accounts la ON la.user_id = u.id
     LEFT JOIN orders o ON o.user_id = u.id
     WHERE u.role = 'customer'
     GROUP BY u.id, la.points_balance
     ORDER BY u.created_at DESC`
  );
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    whatsapp: r.whatsapp,
    createdAt: toIso(r.created_at),
    pointsBalance: r.points_balance ?? 0,
    orderCount: Number(r.order_count),
    totalSpentPaisa: Number(r.total_spent_paisa),
  }));
}

export async function getClaimedAdminHash(): Promise<{ hash: string; salt: string } | null> {
  const res = await dbQuery<{ value: { hash?: string; salt?: string } }>(
    "SELECT value FROM admin_config WHERE key = 'claimed_admin_passcode'"
  );
  const val = res.rows[0]?.value;
  if (val?.hash && val?.salt) {
    return { hash: val.hash, salt: val.salt };
  }
  return null;
}

export async function setClaimedAdminHash(hash: string, salt: string): Promise<void> {
  await dbQuery(
    `INSERT INTO admin_config (key, value, updated_at)
     VALUES ('claimed_admin_passcode', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [JSON.stringify({ hash, salt })]
  );
}

export async function getStaffMembers(): Promise<StaffMember[]> {
  const res = await dbQuery<{
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: StaffRole;
    is_active: boolean;
    passcode_hash: string | null;
  }>('SELECT id, name, email, phone, role, is_active, passcode_hash FROM staff_members ORDER BY created_at ASC');

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone ?? undefined,
    role: r.role,
    isActive: Boolean(r.is_active),
    hasCustomPasscode: Boolean(r.passcode_hash),
  }));
}

export async function findStaffByEmailWithPasscode(email: string) {
  const res = await dbQuery<{
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: StaffRole;
    is_active: boolean;
    passcode_hash: string | null;
    passcode_salt: string | null;
  }>('SELECT * FROM staff_members WHERE LOWER(email) = $1 AND is_active = TRUE LIMIT 1', [
    email.trim().toLowerCase(),
  ]);
  return res.rows[0] || null;
}

export async function upsertStaffMember(
  member: StaffMember,
  passcode?: { hash: string; salt: string }
): Promise<StaffMember[]> {
  if (passcode) {
    await dbQuery(
      `INSERT INTO staff_members (id, name, email, phone, role, is_active, passcode_hash, passcode_salt, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         email = EXCLUDED.email,
         phone = EXCLUDED.phone,
         role = EXCLUDED.role,
         is_active = EXCLUDED.is_active,
         passcode_hash = EXCLUDED.passcode_hash,
         passcode_salt = EXCLUDED.passcode_salt,
         updated_at = NOW()`,
      [
        member.id,
        member.name,
        member.email.toLowerCase(),
        member.phone ?? null,
        member.role,
        member.isActive,
        passcode.hash,
        passcode.salt,
      ]
    );
  } else {
    await dbQuery(
      `INSERT INTO staff_members (id, name, email, phone, role, is_active, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         email = EXCLUDED.email,
         phone = EXCLUDED.phone,
         role = EXCLUDED.role,
         is_active = EXCLUDED.is_active,
         updated_at = NOW()`,
      [
        member.id,
        member.name,
        member.email.toLowerCase(),
        member.phone ?? null,
        member.role,
        member.isActive,
      ]
    );
  }
  return getStaffMembers();
}

export async function deleteStaffMember(id: string): Promise<StaffMember[]> {
  await dbQuery('DELETE FROM staff_members WHERE id = $1', [id]);
  return getStaffMembers();
}

export async function saveRolePermissionsMap(perms: RolePermissionsMap): Promise<void> {
  for (const [role, rolePerms] of Object.entries(perms)) {
    await dbQuery(
      `INSERT INTO role_permissions (role, permissions, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (role) DO UPDATE SET permissions = EXCLUDED.permissions, updated_at = NOW()`,
      [role, JSON.stringify(rolePerms)]
    );
  }
}

export async function getOrCreateLoyaltyAccount(
  userId: string,
  preferredAreaId?: string
): Promise<LoyaltyAccount> {
  const existing = await dbQuery<{
    user_id: string;
    points_balance: number;
    lifetime_earned: number;
    lifetime_redeemed: number;
    profile_bonus_claimed: boolean;
    last_check_in_date: string | null;
    preferred_area_id: string | null;
    updated_at: Date;
  }>('SELECT * FROM loyalty_accounts WHERE user_id = $1', [userId]);

  if (existing.rows[0]) {
    const r = existing.rows[0];
    let nextPreferred = r.preferred_area_id ?? undefined;
    if (preferredAreaId && !r.preferred_area_id) {
      await dbQuery('UPDATE loyalty_accounts SET preferred_area_id = $2 WHERE user_id = $1', [
        userId,
        preferredAreaId,
      ]);
      nextPreferred = preferredAreaId;
    }
    const [txRes, vchRes] = await Promise.all([
      dbQuery<{
        id: string;
        type: LoyaltyTransactionType;
        points_delta: number;
        balance_after: number;
        description: string;
        reference: string | null;
        created_at: Date;
      }>(
        'SELECT * FROM loyalty_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100',
        [userId]
      ),
      dbQuery<{
        id: string;
        code: string;
        title: string;
        points_spent: number;
        discount_paisa: string | number;
        min_order_paisa: string | number;
        status: 'active' | 'used';
        used_order_number: string | null;
        created_at: Date;
      }>('SELECT * FROM loyalty_vouchers WHERE user_id = $1 ORDER BY created_at DESC', [userId]),
    ]);

    return {
      userId: r.user_id,
      pointsBalance: Number(r.points_balance),
      lifetimeEarned: Number(r.lifetime_earned),
      lifetimeRedeemed: Number(r.lifetime_redeemed),
      profileBonusClaimed: Boolean(r.profile_bonus_claimed),
      lastCheckInDate: r.last_check_in_date ?? undefined,
      preferredAreaId: nextPreferred,
      transactions: txRes.rows.map((t) => ({
        id: t.id,
        type: t.type,
        pointsDelta: Number(t.points_delta),
        balanceAfter: Number(t.balance_after),
        description: t.description,
        reference: t.reference ?? undefined,
        createdAt: toIso(t.created_at),
      })),
      vouchers: vchRes.rows.map((v) => ({
        id: v.id,
        code: v.code,
        title: v.title,
        pointsSpent: Number(v.points_spent),
        discountPaisa: Number(v.discount_paisa),
        minOrderPaisa: Number(v.min_order_paisa),
        status: v.status,
        usedOrderNumber: v.used_order_number ?? undefined,
        createdAt: toIso(v.created_at),
      })),
      updatedAt: toIso(r.updated_at),
    };
  }

  // Ensure user row exists if this is an admin/staff token without a users row
  const userCheck = await findUserById(userId);
  if (!userCheck) {
    await dbQuery(
      `INSERT INTO users (id, name, email, role, auth_provider)
       VALUES ($1, 'SM MART Member', $2, 'customer', 'system')
       ON CONFLICT (id) DO NOTHING`,
      [userId, `${userId}@sm-mart.local`]
    );
  }

  const nowIso = new Date().toISOString();
  const txId = `ltx_${crypto.randomUUID().slice(0, 8)}`;

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO loyalty_accounts (
        user_id, points_balance, lifetime_earned, lifetime_redeemed,
        profile_bonus_claimed, preferred_area_id, updated_at
      ) VALUES ($1, $2, $2, 0, FALSE, $3, $4)
      ON CONFLICT (user_id) DO NOTHING`,
      [userId, LOYALTY_WELCOME_POINTS, preferredAreaId ?? null, nowIso]
    );

    await client.query(
      `INSERT INTO loyalty_transactions (
        id, user_id, type, points_delta, balance_after, description, reference, created_at
      ) VALUES ($1, $2, 'earn_welcome', $3, $3, 'SM MART Loyalty Welcome Bonus', 'WELCOME', $4)`,
      [txId, userId, LOYALTY_WELCOME_POINTS, nowIso]
    );
  });

  return getOrCreateLoyaltyAccount(userId, preferredAreaId);
}

export async function addLoyaltyTransaction(
  userId: string,
  type: LoyaltyTransactionType,
  pointsDelta: number,
  description: string,
  reference?: string
): Promise<LoyaltyAccount> {
  await getOrCreateLoyaltyAccount(userId);
  const nowIso = new Date().toISOString();

  await withTransaction(async (client) => {
    const accRes = await client.query<{
      points_balance: number;
      lifetime_earned: number;
      lifetime_redeemed: number;
    }>('SELECT points_balance, lifetime_earned, lifetime_redeemed FROM loyalty_accounts WHERE user_id = $1 FOR UPDATE', [
      userId,
    ]);
    const acc = accRes.rows[0];
    const nextBalance = Math.max(0, Number(acc.points_balance) + pointsDelta);
    const nextEarned =
      pointsDelta > 0 ? Number(acc.lifetime_earned) + pointsDelta : Number(acc.lifetime_earned);
    const nextRedeemed =
      type === 'redeem_voucher'
        ? Number(acc.lifetime_redeemed) + Math.abs(pointsDelta)
        : Number(acc.lifetime_redeemed);

    await client.query(
      `UPDATE loyalty_accounts
       SET points_balance = $2, lifetime_earned = $3, lifetime_redeemed = $4, updated_at = $5
       WHERE user_id = $1`,
      [userId, nextBalance, nextEarned, nextRedeemed, nowIso]
    );

    await client.query(
      `INSERT INTO loyalty_transactions (
        id, user_id, type, points_delta, balance_after, description, reference, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        `ltx_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        type,
        pointsDelta,
        nextBalance,
        description,
        reference ?? null,
        nowIso,
      ]
    );
  });

  return getOrCreateLoyaltyAccount(userId);
}

export async function redeemPointsForVoucher(
  userId: string,
  points: number,
  rewardTitle?: string
): Promise<
  | { ok: true; loyalty: LoyaltyAccount; voucher: LoyaltyVoucher; coupon: Coupon }
  | { ok: false; error: string }
> {
  const current = await getOrCreateLoyaltyAccount(userId);
  const check = validatePointsRedemption(current.pointsBalance, points);
  if (check.ok === false) {
    return { ok: false, error: check.error };
  }

  const voucherCode = `SMMLOYAL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const title =
    rewardTitle || `Rs. ${Math.round(check.discountPaisa / 100)} Loyalty Voucher`;

  const coupon: Coupon = {
    id: `coup_${crypto.randomUUID().slice(0, 8)}`,
    code: voucherCode,
    discountType: 'fixed',
    value: check.discountPaisa,
    minOrderPaisa: check.minOrderPaisa,
    isActive: true,
  };

  const voucher: LoyaltyVoucher = {
    id: `vch_${crypto.randomUUID().slice(0, 8)}`,
    code: voucherCode,
    title,
    pointsSpent: check.points,
    discountPaisa: check.discountPaisa,
    minOrderPaisa: check.minOrderPaisa,
    status: 'active',
    createdAt: nowIso,
  };

  await withTransaction(async (client) => {
    const accRes = await client.query<{
      points_balance: number;
      lifetime_redeemed: number;
    }>('SELECT points_balance, lifetime_redeemed FROM loyalty_accounts WHERE user_id = $1 FOR UPDATE', [
      userId,
    ]);
    const bal = Number(accRes.rows[0].points_balance);
    if (bal < check.points) {
      throw new Error('Insufficient loyalty points balance.');
    }
    const nextBal = bal - check.points;
    const nextRedeemed = Number(accRes.rows[0].lifetime_redeemed) + check.points;

    await client.query(
      `UPDATE loyalty_accounts
       SET points_balance = $2, lifetime_redeemed = $3, updated_at = $4
       WHERE user_id = $1`,
      [userId, nextBal, nextRedeemed, nowIso]
    );

    await client.query(
      `INSERT INTO coupons (id, code, discount_type, value, min_order_paisa, is_active, owner_user_id)
       VALUES ($1, $2, 'fixed', $3, $4, TRUE, $5)`,
      [coupon.id, coupon.code, coupon.value, coupon.minOrderPaisa, userId]
    );

    await client.query(
      `INSERT INTO loyalty_vouchers (
        id, user_id, code, title, points_spent, discount_paisa, min_order_paisa, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8)`,
      [
        voucher.id,
        userId,
        voucher.code,
        voucher.title,
        voucher.pointsSpent,
        voucher.discountPaisa,
        voucher.minOrderPaisa,
        nowIso,
      ]
    );

    await client.query(
      `INSERT INTO loyalty_transactions (
        id, user_id, type, points_delta, balance_after, description, reference, created_at
      ) VALUES ($1, $2, 'redeem_voucher', $3, $4, $5, $6, $7)`,
      [
        `ltx_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        -check.points,
        nextBal,
        `Redeemed ${check.points} pts for ${title} (${voucherCode})`,
        voucherCode,
        nowIso,
      ]
    );
  });

  const updated = await getOrCreateLoyaltyAccount(userId);
  return { ok: true, loyalty: updated, voucher, coupon };
}

export async function claimDailyCheckinAction(userId: string) {
  const loyalty = await getOrCreateLoyaltyAccount(userId);
  const todayIso = new Date().toISOString().slice(0, 10);
  if (loyalty.lastCheckInDate === todayIso) {
    return {
      ok: false as const,
      status: 409,
      error: 'Daily store check-in bonus has already been claimed today. Come back tomorrow.',
    };
  }
  await dbQuery('UPDATE loyalty_accounts SET last_check_in_date = $2 WHERE user_id = $1', [
    userId,
    todayIso,
  ]);
  const updated = await addLoyaltyTransaction(
    userId,
    'earn_bonus',
    LOYALTY_DAILY_CHECKIN_POINTS,
    `Daily Store Check-In (${todayIso})`,
    `CHECKIN-${todayIso}`
  );
  return {
    ok: true as const,
    loyalty: updated,
    awardedPoints: LOYALTY_DAILY_CHECKIN_POINTS,
    message: `Claimed +${LOYALTY_DAILY_CHECKIN_POINTS} daily check-in points.`,
  };
}

export async function claimProfileBonusAction(
  userId: string,
  whatsapp?: string,
  preferredAreaId?: string
) {
  const loyalty = await getOrCreateLoyaltyAccount(userId);
  if (loyalty.profileBonusClaimed) {
    return {
      ok: false as const,
      status: 409,
      error: 'Profile & WhatsApp completion bonus has already been claimed.',
    };
  }
  const user = await findUserById(userId);
  const candidateWhatsapp = (whatsapp || user?.whatsapp || '').trim();
  if (candidateWhatsapp.length < 7) {
    return {
      ok: false as const,
      status: 400,
      error: 'Please enter a valid WhatsApp number before claiming your +25 profile bonus.',
    };
  }
  await dbQuery('UPDATE users SET whatsapp = $2, updated_at = NOW() WHERE id = $1', [
    userId,
    candidateWhatsapp,
  ]);
  await dbQuery(
    `UPDATE loyalty_accounts
     SET profile_bonus_claimed = TRUE,
         preferred_area_id = COALESCE($2, preferred_area_id),
         updated_at = NOW()
     WHERE user_id = $1`,
    [userId, preferredAreaId ?? null]
  );
  const updated = await addLoyaltyTransaction(
    userId,
    'earn_bonus',
    LOYALTY_PROFILE_BONUS_POINTS,
    'WhatsApp & Haroonabad Area Verification Bonus',
    'PROFILE-BONUS'
  );
  return {
    ok: true as const,
    loyalty: updated,
    awardedPoints: LOYALTY_PROFILE_BONUS_POINTS,
    message: `Verified profile and awarded +${LOYALTY_PROFILE_BONUS_POINTS} loyalty points.`,
  };
}

// Customer Addresses, Wishlists & Notifications
export async function getCustomerAddresses(userId: string): Promise<CustomerAddress[]> {
  const res = await dbQuery<{
    id: string;
    label: string;
    recipient_name: string;
    whatsapp: string;
    city: string;
    area_id: string;
    full_address: string;
    landmark: string | null;
    is_default: boolean;
  }>('SELECT * FROM customer_addresses WHERE user_id = $1 ORDER BY is_default DESC, updated_at DESC', [
    userId,
  ]);

  return res.rows.map((r) => ({
    id: r.id,
    label: r.label,
    recipientName: r.recipient_name,
    whatsapp: r.whatsapp,
    city: r.city,
    areaId: r.area_id,
    fullAddress: r.full_address,
    landmark: r.landmark ?? undefined,
    isDefault: Boolean(r.is_default),
  }));
}

export async function upsertCustomerAddress(
  userId: string,
  address: CustomerAddress
): Promise<CustomerAddress[]> {
  await withTransaction(async (client) => {
    if (address.isDefault) {
      await client.query('UPDATE customer_addresses SET is_default = FALSE WHERE user_id = $1', [
        userId,
      ]);
    }
    await client.query(
      `INSERT INTO customer_addresses (
        id, user_id, label, recipient_name, whatsapp, city, area_id, full_address, landmark, is_default, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
      ON CONFLICT (id) DO UPDATE SET
        label = EXCLUDED.label,
        recipient_name = EXCLUDED.recipient_name,
        whatsapp = EXCLUDED.whatsapp,
        city = EXCLUDED.city,
        area_id = EXCLUDED.area_id,
        full_address = EXCLUDED.full_address,
        landmark = EXCLUDED.landmark,
        is_default = EXCLUDED.is_default,
        updated_at = NOW()`,
      [
        address.id,
        userId,
        address.label,
        address.recipientName,
        address.whatsapp,
        address.city,
        address.areaId,
        address.fullAddress,
        address.landmark ?? null,
        address.isDefault,
      ]
    );
  });
  return getCustomerAddresses(userId);
}

export async function deleteCustomerAddress(
  userId: string,
  addressId: string
): Promise<CustomerAddress[]> {
  await dbQuery('DELETE FROM customer_addresses WHERE id = $1 AND user_id = $2', [addressId, userId]);
  return getCustomerAddresses(userId);
}

export async function getCustomerWishlistIds(userId: string): Promise<string[]> {
  const res = await dbQuery<{ product_id: string }>(
    'SELECT product_id FROM customer_wishlists WHERE user_id = $1 ORDER BY created_at DESC',
    [userId]
  );
  return res.rows.map((r) => r.product_id);
}

export async function toggleCustomerWishlist(userId: string, productId: string): Promise<string[]> {
  const existing = await dbQuery(
    'SELECT 1 FROM customer_wishlists WHERE user_id = $1 AND product_id = $2',
    [userId, productId]
  );
  if (existing.rows.length > 0) {
    await dbQuery('DELETE FROM customer_wishlists WHERE user_id = $1 AND product_id = $2', [
      userId,
      productId,
    ]);
  } else {
    await dbQuery(
      'INSERT INTO customer_wishlists (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [userId, productId]
    );
  }
  return getCustomerWishlistIds(userId);
}

export async function getCustomerNotifications(userId: string): Promise<CustomerNotification[]> {
  const res = await dbQuery<{
    id: string;
    title: string;
    message: string;
    type: CustomerNotification['type'];
    is_read: boolean;
    created_at: Date;
  }>(
    'SELECT id, title, message, type, is_read, created_at FROM customer_notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30',
    [userId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    message: r.message,
    type: r.type,
    isRead: Boolean(r.is_read),
    createdAt: toIso(r.created_at),
  }));
}

export async function markCustomerNotificationRead(userId: string, notifId: string): Promise<void> {
  await dbQuery(
    'UPDATE customer_notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
    [notifId, userId]
  );
}

// Contact & Support Requests
export async function createContactRequest(input: {
  userId?: string;
  name: string;
  whatsapp: string;
  email?: string;
  subject: string;
  message: string;
}): Promise<ContactRequestRecord> {
  const id = `cnt_${crypto.randomUUID().slice(0, 10)}`;
  const nowIso = new Date().toISOString();
  await dbQuery(
    `INSERT INTO contact_requests (
      id, user_id, name, whatsapp, email, subject, message, status, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'open', $8, $8)`,
    [
      id,
      input.userId ?? null,
      input.name,
      input.whatsapp,
      input.email || '',
      input.subject,
      input.message,
      nowIso,
    ]
  );
  return {
    id,
    userId: input.userId,
    name: input.name,
    whatsapp: input.whatsapp,
    email: input.email || '',
    subject: input.subject,
    message: input.message,
    status: 'open',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function listContactRequests(): Promise<ContactRequestRecord[]> {
  const res = await dbQuery<{
    id: string;
    user_id: string | null;
    name: string;
    whatsapp: string;
    email: string;
    subject: string;
    message: string;
    status: 'open' | 'in_progress' | 'resolved';
    admin_note: string | null;
    created_at: Date;
    updated_at: Date;
  }>('SELECT * FROM contact_requests ORDER BY created_at DESC LIMIT 200');

  return res.rows.map((r) => ({
    id: r.id,
    userId: r.user_id ?? undefined,
    name: r.name,
    whatsapp: r.whatsapp,
    email: r.email,
    subject: r.subject,
    message: r.message,
    status: r.status,
    adminNote: r.admin_note ?? undefined,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  }));
}

export async function updateContactRequestStatus(
  id: string,
  status: 'open' | 'in_progress' | 'resolved',
  adminNote?: string
): Promise<boolean> {
  const res = await dbQuery(
    'UPDATE contact_requests SET status = $2, admin_note = COALESCE($3, admin_note), updated_at = NOW() WHERE id = $1 RETURNING id',
    [id, status, adminNote ?? null]
  );
  return res.rowCount !== null && res.rowCount > 0;
}

export async function getAuditLogs(limitCount = 100): Promise<AuditLogRecord[]> {
  const res = await dbQuery<{
    id: string;
    actor_id: string;
    actor_email: string;
    actor_role: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    details: Record<string, unknown>;
    ip_address: string | null;
    created_at: Date;
  }>('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1', [limitCount]);

  return res.rows.map((r) => ({
    id: r.id,
    actorId: r.actor_id,
    actorEmail: r.actor_email,
    actorRole: r.actor_role,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id ?? undefined,
    details: r.details || {},
    ipAddress: r.ip_address ?? undefined,
    createdAt: toIso(r.created_at),
  }));
}
