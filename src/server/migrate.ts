import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dbQuery, getPool, isDatabaseConfigured, withTransaction } from './db.ts';
import { cloneRolePermissions, DEFAULT_ROLE_PERMISSIONS } from '../lib/rbac.ts';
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
} from '../lib/seedData.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../db/migrations');

let readyPromise: Promise<void> | null = null;

export async function runMigrations(): Promise<string[]> {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is required to run Neon PostgreSQL migrations.');
  }

  await dbQuery(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const appliedRes = await dbQuery<{ version: string }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC'
  );
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  if (!fs.existsSync(MIGRATIONS_DIR)) {
    throw new Error(`Migrations directory not found: ${MIGRATIONS_DIR}`);
  }

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const newlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await withTransaction(async (client) => {
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
        [file]
      );
    });
    newlyApplied.push(file);
  }

  return newlyApplied;
}

export async function seedInitialDataIfEmpty(): Promise<boolean> {
  const countRes = await dbQuery<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM categories');
  const existingCount = Number(countRes.rows[0]?.cnt || '0');
  if (existingCount > 0) {
    return false;
  }

  await withTransaction(async (client) => {
    // Re-check inside transaction to avoid concurrent cold-start double-seeding
    const innerCount = await client.query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM categories'
    );
    if (Number(innerCount.rows[0]?.cnt || '0') > 0) return;

    for (const cat of INITIAL_CATEGORIES) {
      await client.query(
        `INSERT INTO categories (
          id, name, slug, description, image_url, icon_key, display_order, is_active, subcategories, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
        ON CONFLICT (id) DO NOTHING`,
        [
          cat.id,
          cat.name,
          cat.slug,
          cat.description,
          cat.imageUrl ?? null,
          cat.iconKey,
          cat.displayOrder,
          cat.isActive,
          JSON.stringify(cat.subcategories || []),
          cat.updatedAt,
        ]
      );
    }

    for (const brand of INITIAL_BRANDS) {
      await client.query(
        `INSERT INTO brands (id, name, slug, is_active)
         VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
        [brand.id, brand.name, brand.slug, brand.isActive]
      );
    }

    for (const prod of INITIAL_PRODUCTS) {
      await client.query(
        `INSERT INTO products (
          id, name, slug, sku, barcode, description, category_id, subcategory_id, brand_id,
          purchase_cost_paisa, selling_price_paisa, discount_price_paisa, unit, product_type,
          allow_custom_weight, min_weight_grams, max_weight_grams, weight_step_grams,
          available_stock, low_stock_threshold, batch_number, expiry_date, tags,
          seo_title, seo_description, is_active, is_featured, is_best_seller,
          is_daily_deal, is_new_arrival, is_special_offer, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9,
          $10, $11, $12, $13, $14,
          $15, $16, $17, $18,
          $19, $20, $21, $22, $23::jsonb,
          $24, $25, $26, $27, $28,
          $29, $30, $31, $32
        ) ON CONFLICT (id) DO NOTHING`,
        [
          prod.id,
          prod.name,
          prod.slug,
          prod.sku,
          prod.barcode,
          prod.description,
          prod.categoryId,
          prod.subcategoryId ?? null,
          prod.brandId ?? null,
          prod.purchaseCostPaisa,
          prod.sellingPricePaisa,
          prod.discountPricePaisa ?? null,
          prod.unit,
          prod.productType,
          prod.allowCustomWeight,
          prod.minWeightGrams ?? null,
          prod.maxWeightGrams ?? null,
          prod.weightStepGrams ?? null,
          prod.availableStock,
          prod.lowStockThreshold,
          prod.batchNumber ?? null,
          prod.expiryDate ?? null,
          JSON.stringify(prod.tags || []),
          prod.seoTitle,
          prod.seoDescription,
          prod.isActive,
          prod.isFeatured,
          prod.isBestSeller,
          prod.isDailyDeal,
          prod.isNewArrival,
          prod.isSpecialOffer,
          prod.updatedAt,
        ]
      );

      for (let idx = 0; idx < (prod.variants || []).length; idx++) {
        const v = prod.variants[idx];
        await client.query(
          `INSERT INTO product_variants (
            id, product_id, label, unit, quantity_value, weight_grams_or_ml,
            price_paisa, discount_price_paisa, sku_suffix, display_order
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (id) DO NOTHING`,
          [
            v.id,
            prod.id,
            v.label,
            v.unit,
            v.quantityValue,
            v.weightGramsOrMl ?? null,
            v.pricePaisa,
            v.discountPricePaisa ?? null,
            v.skuSuffix,
            idx,
          ]
        );
      }

      for (let idx = 0; idx < (prod.images || []).length; idx++) {
        const imgUrl = prod.images[idx];
        await client.query(
          `INSERT INTO product_images (
            id, product_id, url, is_primary, display_order
          ) VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (id) DO NOTHING`,
          [`img_${prod.id}_${idx}`, prod.id, imgUrl, idx === 0, idx]
        );
      }
    }

    for (const b of INITIAL_BATCHES) {
      await client.query(
        `INSERT INTO product_batches (
          id, product_id, batch_number, expiry_date, quantity, damaged_quantity, unit_cost_paisa, received_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (id) DO NOTHING`,
        [
          b.id,
          b.productId,
          b.batchNumber,
          b.expiryDate ?? null,
          b.quantity,
          b.damagedQuantity,
          b.unitCostPaisa,
          b.receivedAt,
        ]
      );
    }

    for (const z of INITIAL_SERVICE_ZONES) {
      await client.query(
        `INSERT INTO service_zones (
          id, city, area_name, delivery_available, rules_confirmed,
          charge_paisa, min_order_paisa, free_delivery_threshold_paisa, cutoff_time, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO NOTHING`,
        [
          z.id,
          z.city,
          z.areaName,
          z.deliveryAvailable,
          z.rulesConfirmed,
          z.chargePaisa,
          z.minOrderPaisa,
          z.freeDeliveryThresholdPaisa,
          z.cutoffTime,
          z.updatedAt,
        ]
      );
    }

    for (const slot of INITIAL_DELIVERY_SLOTS) {
      await client.query(
        `INSERT INTO delivery_slots (id, label, cutoff_time, capacity, is_active)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING`,
        [slot.id, slot.label, slot.cutoffTime, slot.capacity, slot.isActive]
      );
    }

    await client.query(
      `INSERT INTO store_settings (
        id, store_name, hours_configured, delivery_configured,
        temporarily_closed, closure_reason, weekly_schedule, holidays, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)
      ON CONFLICT (id) DO NOTHING`,
      [
        INITIAL_STORE_SETTINGS.id,
        INITIAL_STORE_SETTINGS.storeName,
        INITIAL_STORE_SETTINGS.hoursConfigured,
        INITIAL_STORE_SETTINGS.deliveryConfigured,
        INITIAL_STORE_SETTINGS.temporarilyClosed,
        INITIAL_STORE_SETTINGS.closureReason,
        JSON.stringify(INITIAL_STORE_SETTINGS.weeklySchedule),
        JSON.stringify(INITIAL_STORE_SETTINGS.holidays),
        INITIAL_STORE_SETTINGS.updatedAt,
      ]
    );

    for (const coupon of INITIAL_COUPONS) {
      await client.query(
        `INSERT INTO coupons (id, code, discount_type, value, min_order_paisa, expires_at, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
        [
          coupon.id,
          coupon.code.toUpperCase(),
          coupon.discountType,
          coupon.value,
          coupon.minOrderPaisa,
          coupon.expiresAt ?? null,
          coupon.isActive,
        ]
      );
    }

    for (const rider of INITIAL_RIDERS) {
      await client.query(
        `INSERT INTO riders (id, name, whatsapp, vehicle, is_available)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING`,
        [rider.id, rider.name, rider.whatsapp, rider.vehicle, rider.isAvailable]
      );
    }

    for (const rev of INITIAL_REVIEWS) {
      await client.query(
        `INSERT INTO reviews (id, user_id, author_name, product_id, rating, comment, is_approved, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
        [
          rev.id,
          rev.userId,
          rev.authorName,
          rev.productId ?? null,
          rev.rating,
          rev.comment,
          rev.isApproved,
          rev.createdAt,
        ]
      );
    }

    for (let idx = 0; idx < INITIAL_BANNERS.length; idx++) {
      const b = INITIAL_BANNERS[idx];
      await client.query(
        `INSERT INTO banners (id, title, subtitle, cta_label, cta_target, image_url, is_active, display_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
        [b.id, b.title, b.subtitle, b.ctaLabel, b.ctaTarget, b.imageUrl ?? null, b.isActive, idx]
      );
    }

    await client.query(
      `INSERT INTO promo_announcements (
        id, enabled, badge_text, title, description, highlights, cta_label, cta_target, image_url, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)
      ON CONFLICT (id) DO NOTHING`,
      [
        INITIAL_PROMO_ANNOUNCEMENT.id,
        INITIAL_PROMO_ANNOUNCEMENT.enabled,
        INITIAL_PROMO_ANNOUNCEMENT.badgeText,
        INITIAL_PROMO_ANNOUNCEMENT.title,
        INITIAL_PROMO_ANNOUNCEMENT.description,
        JSON.stringify(INITIAL_PROMO_ANNOUNCEMENT.highlights),
        INITIAL_PROMO_ANNOUNCEMENT.ctaLabel,
        INITIAL_PROMO_ANNOUNCEMENT.ctaTarget,
        INITIAL_PROMO_ANNOUNCEMENT.imageUrl ?? null,
        INITIAL_PROMO_ANNOUNCEMENT.updatedAt,
      ]
    );

    for (const member of INITIAL_STAFF) {
      await client.query(
        `INSERT INTO staff_members (id, name, email, phone, role, is_active)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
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

    const perms = cloneRolePermissions(DEFAULT_ROLE_PERMISSIONS);
    for (const [role, rolePerms] of Object.entries(perms)) {
      await client.query(
        `INSERT INTO role_permissions (role, permissions)
         VALUES ($1, $2::jsonb) ON CONFLICT (role) DO NOTHING`,
        [role, JSON.stringify(rolePerms)]
      );
    }
  });

  return true;
}

export async function ensureDatabaseReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      await runMigrations();
      await seedInitialDataIfEmpty();
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

// Allow running directly via `npm run db:migrate`
const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('migrate.ts');

if (isDirectExecution) {
  (async () => {
    try {
      const applied = await runMigrations();
      const seeded = await seedInitialDataIfEmpty();
      console.log(
        `[SM MART DB] Migrations applied: ${applied.length ? applied.join(', ') : 'none (up to date)'}. Initial seed: ${seeded ? 'inserted' : 'already present'}.`
      );
      await getPool().end();
      process.exit(0);
    } catch (err) {
      console.error('[SM MART DB] Migration failed:', err);
      process.exit(1);
    }
  })();
}
