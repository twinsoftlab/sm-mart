import crypto from 'node:crypto';
import { dbQuery, withTransaction } from '../db.ts';
import {
  buildCloudinaryThumbnailUrl,
  deleteCloudinaryAsset,
  extractCloudinaryPublicId,
} from '../cloudinary.ts';
import {
  getEffectiveProductPricePaisa,
  triggerPriceDropAlertsForProduct,
  upsertPriceDropAlert,
} from '../../lib/priceAlerts.ts';
import {
  Banner,
  Brand,
  Category,
  Coupon,
  DeliverySlot,
  InventoryMovement,
  PriceDropAlert,
  Product,
  ProductBatch,
  ProductVariant,
  PromoAnnouncement,
  Review,
  Rider,
  ServiceZone,
  SM_MART_INFO,
  StoreSettings,
} from '../../lib/types.ts';
import { INITIAL_PROMO_ANNOUNCEMENT, INITIAL_STORE_SETTINGS } from '../../lib/seedData.ts';

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

export async function getCategories(): Promise<Category[]> {
  const res = await dbQuery<{
    id: string;
    name: string;
    slug: string;
    description: string;
    image_url: string | null;
    icon_key: string;
    display_order: number;
    is_active: boolean;
    subcategories: Category['subcategories'];
    updated_at: Date;
  }>('SELECT * FROM categories ORDER BY display_order ASC, name ASC');

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    imageUrl: r.image_url ?? undefined,
    iconKey: r.icon_key,
    displayOrder: Number(r.display_order),
    isActive: Boolean(r.is_active),
    subcategories: Array.isArray(r.subcategories) ? r.subcategories : [],
    updatedAt: toIso(r.updated_at),
  }));
}

export async function upsertCategory(cat: Category): Promise<Category> {
  const existing = await dbQuery<{ image_public_id: string | null; image_url: string | null }>(
    'SELECT image_public_id, image_url FROM categories WHERE id = $1',
    [cat.id]
  );
  const oldPublicId =
    existing.rows[0]?.image_public_id ||
    (existing.rows[0]?.image_url ? extractCloudinaryPublicId(existing.rows[0].image_url) : null);
  const newPublicId = cat.imageUrl ? extractCloudinaryPublicId(cat.imageUrl) : null;

  await dbQuery(
    `INSERT INTO categories (
      id, name, slug, description, image_url, image_public_id, icon_key, display_order, is_active, subcategories, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      slug = EXCLUDED.slug,
      description = EXCLUDED.description,
      image_url = EXCLUDED.image_url,
      image_public_id = EXCLUDED.image_public_id,
      icon_key = EXCLUDED.icon_key,
      display_order = EXCLUDED.display_order,
      is_active = EXCLUDED.is_active,
      subcategories = EXCLUDED.subcategories,
      updated_at = EXCLUDED.updated_at`,
    [
      cat.id,
      cat.name,
      cat.slug,
      cat.description,
      cat.imageUrl ?? null,
      newPublicId,
      cat.iconKey,
      cat.displayOrder,
      cat.isActive,
      JSON.stringify(cat.subcategories || []),
      cat.updatedAt,
    ]
  );

  if (oldPublicId && oldPublicId !== newPublicId) {
    void deleteCloudinaryAsset(oldPublicId).catch(() => {});
  }

  return cat;
}

export async function deleteCategory(id: string): Promise<void> {
  const existing = await dbQuery<{ image_public_id: string | null; image_url: string | null }>(
    'SELECT image_public_id, image_url FROM categories WHERE id = $1',
    [id]
  );
  await dbQuery('DELETE FROM categories WHERE id = $1', [id]);
  const oldPublicId =
    existing.rows[0]?.image_public_id ||
    (existing.rows[0]?.image_url ? extractCloudinaryPublicId(existing.rows[0].image_url) : null);
  if (oldPublicId) {
    void deleteCloudinaryAsset(oldPublicId).catch(() => {});
  }
}

export async function getBrands(): Promise<Brand[]> {
  const res = await dbQuery<{ id: string; name: string; slug: string; is_active: boolean }>(
    'SELECT id, name, slug, is_active FROM brands ORDER BY name ASC'
  );
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    isActive: Boolean(r.is_active),
  }));
}

export async function upsertBrand(brand: Brand): Promise<Brand> {
  await dbQuery(
    `INSERT INTO brands (id, name, slug, is_active)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       slug = EXCLUDED.slug,
       is_active = EXCLUDED.is_active`,
    [brand.id, brand.name, brand.slug, brand.isActive]
  );
  return brand;
}

export async function getProducts(includePurchaseCost = false): Promise<Product[]> {
  const [prodRes, varRes, imgRes] = await Promise.all([
    dbQuery<{
      id: string;
      name: string;
      slug: string;
      sku: string;
      barcode: string;
      description: string;
      category_id: string;
      subcategory_id: string | null;
      brand_id: string | null;
      purchase_cost_paisa: string | number;
      selling_price_paisa: string | number;
      discount_price_paisa: string | number | null;
      unit: Product['unit'];
      product_type: Product['productType'];
      allow_custom_weight: boolean;
      min_weight_grams: number | null;
      max_weight_grams: number | null;
      weight_step_grams: number | null;
      available_stock: string | number;
      low_stock_threshold: string | number;
      batch_number: string | null;
      expiry_date: string | null;
      tags: string[];
      seo_title: string;
      seo_description: string;
      is_active: boolean;
      is_featured: boolean;
      is_best_seller: boolean;
      is_daily_deal: boolean;
      is_new_arrival: boolean;
      is_special_offer: boolean;
      updated_at: Date;
    }>('SELECT * FROM products ORDER BY created_at DESC, name ASC'),
    dbQuery<{
      id: string;
      product_id: string;
      label: string;
      unit: ProductVariant['unit'];
      quantity_value: string | number;
      weight_grams_or_ml: number | null;
      price_paisa: string | number;
      discount_price_paisa: string | number | null;
      sku_suffix: string;
    }>('SELECT * FROM product_variants ORDER BY display_order ASC'),
    dbQuery<{
      product_id: string;
      url: string;
    }>('SELECT product_id, url FROM product_images ORDER BY display_order ASC'),
  ]);

  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const v of varRes.rows) {
    const list = variantsByProduct.get(v.product_id) || [];
    list.push({
      id: v.id,
      label: v.label,
      unit: v.unit,
      quantityValue: Number(v.quantity_value),
      weightGramsOrMl: v.weight_grams_or_ml ?? undefined,
      pricePaisa: Number(v.price_paisa),
      discountPricePaisa: v.discount_price_paisa != null ? Number(v.discount_price_paisa) : undefined,
      skuSuffix: v.sku_suffix,
    });
    variantsByProduct.set(v.product_id, list);
  }

  const videosByProduct = new Map<string, string[]>();
  for (const p of prodRes.rows) {
    const rawVideos = (p as typeof p & { videos?: unknown }).videos;
    videosByProduct.set(p.id, Array.isArray(rawVideos) ? rawVideos.filter((v): v is string => typeof v === 'string') : []);
  }

  const imagesByProduct = new Map<string, string[]>();
  for (const img of imgRes.rows) {
    const list = imagesByProduct.get(img.product_id) || [];
    list.push(img.url);
    imagesByProduct.set(img.product_id, list);
  }

  return prodRes.rows.map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    barcode: p.barcode,
    images: imagesByProduct.get(p.id) || [],
    videos: videosByProduct.get(p.id) || [],
    description: p.description,
    categoryId: p.category_id,
    subcategoryId: p.subcategory_id ?? undefined,
    brandId: p.brand_id ?? undefined,
    purchaseCostPaisa: includePurchaseCost ? Number(p.purchase_cost_paisa) : 0,
    sellingPricePaisa: Number(p.selling_price_paisa),
    discountPricePaisa: p.discount_price_paisa != null ? Number(p.discount_price_paisa) : undefined,
    unit: p.unit,
    productType: p.product_type,
    variants: variantsByProduct.get(p.id) || [],
    allowCustomWeight: Boolean(p.allow_custom_weight),
    minWeightGrams: p.min_weight_grams ?? undefined,
    maxWeightGrams: p.max_weight_grams ?? undefined,
    weightStepGrams: p.weight_step_grams ?? undefined,
    availableStock: Number(p.available_stock),
    lowStockThreshold: Number(p.low_stock_threshold),
    batchNumber: p.batch_number ?? undefined,
    expiryDate: p.expiry_date ?? undefined,
    tags: Array.isArray(p.tags) ? p.tags : [],
    seoTitle: p.seo_title,
    seoDescription: p.seo_description,
    isActive: Boolean(p.is_active),
    isFeatured: Boolean(p.is_featured),
    isBestSeller: Boolean(p.is_best_seller),
    isDailyDeal: Boolean(p.is_daily_deal),
    isNewArrival: Boolean(p.is_new_arrival),
    isSpecialOffer: Boolean(p.is_special_offer),
    updatedAt: toIso(p.updated_at),
  }));
}

export async function getProductById(id: string, includePurchaseCost = true): Promise<Product | null> {
  const all = await getProducts(includePurchaseCost);
  return all.find((p) => p.id === id) || null;
}

export async function saveProduct(product: Product): Promise<{
  product: Product;
  triggeredPriceDropCount: number;
}> {
  const existing = await getProductById(product.id, true);
  const oldPublicIds = (existing?.images || [])
    .map((u) => extractCloudinaryPublicId(u))
    .filter((id): id is string => Boolean(id));
  const oldVideoPublicIds = (existing?.videos || [])
    .map((u) => extractCloudinaryPublicId(u, 'video'))
    .filter((id): id is string => Boolean(id));
  const newPublicIds = new Set(
    (product.images || [])
      .map((u) => extractCloudinaryPublicId(u))
      .filter((id): id is string => Boolean(id))
  );
  const newVideoPublicIds = new Set(
    (product.videos || [])
      .map((u) => extractCloudinaryPublicId(u, 'video'))
      .filter((id): id is string => Boolean(id))
  );

  let triggeredPriceDropCount = 0;

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO products (
        id, name, slug, sku, barcode, description, category_id, subcategory_id, brand_id, videos,
        purchase_cost_paisa, selling_price_paisa, discount_price_paisa, unit, product_type,
        allow_custom_weight, min_weight_grams, max_weight_grams, weight_step_grams,
        available_stock, low_stock_threshold, batch_number, expiry_date, tags,
        seo_title, seo_description, is_active, is_featured, is_best_seller,
        is_daily_deal, is_new_arrival, is_special_offer, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb,
        $11, $12, $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21, $22, $23, $24::jsonb,
        $25, $26, $27, $28, $29,
        $30, $31, $32, $33
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        slug = EXCLUDED.slug,
        sku = EXCLUDED.sku,
        barcode = EXCLUDED.barcode,
        description = EXCLUDED.description,
        videos = EXCLUDED.videos,
        category_id = EXCLUDED.category_id,
        subcategory_id = EXCLUDED.subcategory_id,
        brand_id = EXCLUDED.brand_id,
        purchase_cost_paisa = EXCLUDED.purchase_cost_paisa,
        selling_price_paisa = EXCLUDED.selling_price_paisa,
        discount_price_paisa = EXCLUDED.discount_price_paisa,
        unit = EXCLUDED.unit,
        product_type = EXCLUDED.product_type,
        allow_custom_weight = EXCLUDED.allow_custom_weight,
        min_weight_grams = EXCLUDED.min_weight_grams,
        max_weight_grams = EXCLUDED.max_weight_grams,
        weight_step_grams = EXCLUDED.weight_step_grams,
        available_stock = EXCLUDED.available_stock,
        low_stock_threshold = EXCLUDED.low_stock_threshold,
        batch_number = EXCLUDED.batch_number,
        expiry_date = EXCLUDED.expiry_date,
        tags = EXCLUDED.tags,
        seo_title = EXCLUDED.seo_title,
        seo_description = EXCLUDED.seo_description,
        is_active = EXCLUDED.is_active,
        is_featured = EXCLUDED.is_featured,
        is_best_seller = EXCLUDED.is_best_seller,
        is_daily_deal = EXCLUDED.is_daily_deal,
        is_new_arrival = EXCLUDED.is_new_arrival,
        is_special_offer = EXCLUDED.is_special_offer,
        updated_at = EXCLUDED.updated_at`,
      [
        product.id,
        product.name,
        product.slug,
        product.sku,
        product.barcode,
        product.description,
        JSON.stringify(product.videos || []),
        product.categoryId,
        product.subcategoryId ?? null,
        product.brandId ?? null,
        product.purchaseCostPaisa,
        product.sellingPricePaisa,
        product.discountPricePaisa ?? null,
        product.unit,
        product.productType,
        product.allowCustomWeight,
        product.minWeightGrams ?? null,
        product.maxWeightGrams ?? null,
        product.weightStepGrams ?? null,
        product.availableStock,
        product.lowStockThreshold,
        product.batchNumber ?? null,
        product.expiryDate ?? null,
        JSON.stringify(product.tags || []),
        product.seoTitle,
        product.seoDescription,
        product.isActive,
        product.isFeatured,
        product.isBestSeller,
        product.isDailyDeal,
        product.isNewArrival,
        product.isSpecialOffer,
        product.updatedAt,
      ]
    );

    await client.query('DELETE FROM product_variants WHERE product_id = $1', [product.id]);
    for (let idx = 0; idx < (product.variants || []).length; idx++) {
      const v = product.variants[idx];
      await client.query(
        `INSERT INTO product_variants (
          id, product_id, label, unit, quantity_value, weight_grams_or_ml,
          price_paisa, discount_price_paisa, sku_suffix, display_order
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          v.id || `var_${crypto.randomUUID().slice(0, 8)}`,
          product.id,
          v.label,
          v.unit,
          v.quantityValue,
          v.weightGramsOrMl ?? null,
          v.pricePaisa,
          v.discountPricePaisa ?? null,
          v.skuSuffix || '',
          idx,
        ]
      );
    }

    await client.query('DELETE FROM product_images WHERE product_id = $1', [product.id]);
    for (let idx = 0; idx < (product.images || []).length; idx++) {
      const imgUrl = product.images[idx];
      const publicId = extractCloudinaryPublicId(imgUrl);
      const thumbnailUrl = publicId ? buildCloudinaryThumbnailUrl(imgUrl) : null;
      await client.query(
        `INSERT INTO product_images (
          id, product_id, url, public_id, thumbnail_url, is_primary, display_order
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          `img_${product.id}_${idx}_${crypto.randomUUID().slice(0, 4)}`,
          product.id,
          imgUrl,
          publicId,
          thumbnailUrl,
          idx === 0,
          idx,
        ]
      );
    }

    if (!existing && product.availableStock > 0) {
      await client.query(
        `INSERT INTO product_batches (
          id, product_id, batch_number, expiry_date, quantity, damaged_quantity, unit_cost_paisa, received_at
        ) VALUES ($1, $2, $3, $4, $5, 0, $6, $7)`,
        [
          `batch_${crypto.randomUUID().slice(0, 8)}`,
          product.id,
          product.batchNumber || `B-${Date.now().toString().slice(-4)}`,
          product.expiryDate ?? null,
          product.availableStock,
          product.purchaseCostPaisa,
          product.updatedAt,
        ]
      );
    }
  });

  // Delete removed Cloudinary images and videos asynchronously
  for (const oldId of oldPublicIds) {
    if (!newPublicIds.has(oldId)) {
      void deleteCloudinaryAsset(oldId).catch(() => {});
    }
  }
  for (const oldId of oldVideoPublicIds) {
    if (!newVideoPublicIds.has(oldId)) void deleteCloudinaryAsset(oldId, 'video').catch(() => {});
  }

  // Trigger price-drop alerts if price decreased
  if (existing) {
    const previousPricePaisa = getEffectiveProductPricePaisa(existing);
    const nextPricePaisa = getEffectiveProductPricePaisa(product);
    if (nextPricePaisa < previousPricePaisa) {
      const alerts = await getPriceDropAlerts();
      const triggerRes = triggerPriceDropAlertsForProduct(alerts, {
        productId: product.id,
        previousPricePaisa,
        nextPricePaisa,
        nowIso: product.updatedAt,
      });
      triggeredPriceDropCount = triggerRes.triggeredAlerts.length;
      for (const a of triggerRes.triggeredAlerts) {
        await dbQuery(
          `UPDATE price_drop_alerts
           SET status = 'notified', triggered_at = $2, last_notified_price_paisa = $3
           WHERE id = $1`,
          [a.id, a.notifiedAt ?? product.updatedAt, a.notifiedPricePaisa ?? nextPricePaisa]
        );
      }
    }
  }

  return { product, triggeredPriceDropCount };
}

export async function deleteProduct(id: string): Promise<void> {
  const existing = await getProductById(id, true);
  await dbQuery('DELETE FROM products WHERE id = $1', [id]);
  if (existing) {
    for (const url of existing.images || []) {
      const pid = extractCloudinaryPublicId(url);
      if (pid) void deleteCloudinaryAsset(pid).catch(() => {});
    }
    for (const url of existing.videos || []) {
      const pid = extractCloudinaryPublicId(url, 'video');
      if (pid) void deleteCloudinaryAsset(pid, 'video').catch(() => {});
    }
  }
}

export async function getBatches(): Promise<ProductBatch[]> {
  const res = await dbQuery<{
    id: string;
    product_id: string;
    batch_number: string;
    expiry_date: string | null;
    quantity: string | number;
    damaged_quantity: string | number;
    unit_cost_paisa: string | number;
    received_at: Date;
  }>('SELECT * FROM product_batches ORDER BY received_at DESC');

  return res.rows.map((r) => ({
    id: r.id,
    productId: r.product_id,
    batchNumber: r.batch_number,
    expiryDate: r.expiry_date ?? undefined,
    quantity: Number(r.quantity),
    damagedQuantity: Number(r.damaged_quantity),
    unitCostPaisa: Number(r.unit_cost_paisa),
    receivedAt: toIso(r.received_at),
  }));
}

export async function getMovements(limitCount = 100): Promise<InventoryMovement[]> {
  const res = await dbQuery<{
    id: string;
    product_id: string | null;
    product_name: string;
    type: InventoryMovement['type'];
    quantity_delta: string | number;
    reference: string;
    actor_name: string;
    note: string | null;
    created_at: Date;
  }>('SELECT * FROM inventory_movements ORDER BY created_at DESC LIMIT $1', [limitCount]);

  return res.rows.map((r) => ({
    id: r.id,
    productId: r.product_id || '',
    productName: r.product_name,
    type: r.type,
    quantityDelta: Number(r.quantity_delta),
    reference: r.reference,
    actorName: r.actor_name,
    note: r.note ?? undefined,
    createdAt: toIso(r.created_at),
  }));
}

export async function receiveStock(params: {
  productId: string;
  batchNumber?: string;
  expiryDate?: string;
  quantity: number;
  unitCostPaisa?: number;
  actorName: string;
}): Promise<{ product: Product; batch: ProductBatch; movements: InventoryMovement[] } | null> {
  const existing = await getProductById(params.productId, true);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const batch: ProductBatch = {
    id: `batch_${crypto.randomUUID().slice(0, 8)}`,
    productId: existing.id,
    batchNumber: params.batchNumber || `RCV-${Date.now().toString().slice(-5)}`,
    expiryDate: params.expiryDate || undefined,
    quantity: params.quantity,
    damagedQuantity: 0,
    unitCostPaisa: params.unitCostPaisa ?? existing.purchaseCostPaisa,
    receivedAt: nowIso,
  };

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO product_batches (
        id, product_id, batch_number, expiry_date, quantity, damaged_quantity, unit_cost_paisa, received_at
      ) VALUES ($1, $2, $3, $4, $5, 0, $6, $7)`,
      [
        batch.id,
        batch.productId,
        batch.batchNumber,
        batch.expiryDate ?? null,
        batch.quantity,
        batch.unitCostPaisa,
        batch.receivedAt,
      ]
    );

    const nextStock = Number((existing.availableStock + params.quantity).toFixed(2));
    const nextCost = params.unitCostPaisa ?? existing.purchaseCostPaisa;

    await client.query(
      `UPDATE products
       SET available_stock = $2, purchase_cost_paisa = $3, updated_at = $4
       WHERE id = $1`,
      [existing.id, nextStock, nextCost, nowIso]
    );

    await client.query(
      `INSERT INTO inventory_movements (
        id, product_id, product_name, type, quantity_delta, reference, actor_name, note, created_at
      ) VALUES ($1, $2, $3, 'receive', $4, $5, $6, $7, $8)`,
      [
        `mov_${crypto.randomUUID().slice(0, 8)}`,
        existing.id,
        existing.name,
        params.quantity,
        batch.batchNumber,
        params.actorName,
        `Stock received (Exp: ${params.expiryDate || 'N/A'})`,
        nowIso,
      ]
    );
  });

  const updatedProduct = (await getProductById(existing.id, true))!;
  const movements = await getMovements(100);
  return { product: updatedProduct, batch, movements };
}

export async function adjustStock(params: {
  productId: string;
  type: 'adjust' | 'damaged';
  quantity: number;
  note?: string;
  actorName: string;
}): Promise<{ product: Product; movements: InventoryMovement[] } | null> {
  const existing = await getProductById(params.productId, true);
  if (!existing) return null;

  const nowIso = new Date().toISOString();

  await withTransaction(async (client) => {
    if (params.type === 'damaged') {
      const deduct = Math.min(existing.availableStock, Math.abs(params.quantity));
      const nextStock = Number((existing.availableStock - deduct).toFixed(2));
      await client.query(
        'UPDATE products SET available_stock = $2, updated_at = $3 WHERE id = $1',
        [existing.id, nextStock, nowIso]
      );

      const batchRes = await client.query<{ id: string }>(
        'SELECT id FROM product_batches WHERE product_id = $1 AND quantity > 0 ORDER BY received_at ASC LIMIT 1',
        [existing.id]
      );
      if (batchRes.rows[0]) {
        await client.query(
          'UPDATE product_batches SET damaged_quantity = damaged_quantity + $2 WHERE id = $1',
          [batchRes.rows[0].id, deduct]
        );
      }

      await client.query(
        `INSERT INTO inventory_movements (
          id, product_id, product_name, type, quantity_delta, reference, actor_name, note, created_at
        ) VALUES ($1, $2, $3, 'damaged', $4, 'DMG-LOG', $5, $6, $7)`,
        [
          `mov_${crypto.randomUUID().slice(0, 8)}`,
          existing.id,
          existing.name,
          -deduct,
          params.actorName,
          params.note || 'Damaged / spoiled stock written off',
          nowIso,
        ]
      );
    } else {
      const nextStock = Math.max(0, Number((existing.availableStock + params.quantity).toFixed(2)));
      await client.query(
        'UPDATE products SET available_stock = $2, updated_at = $3 WHERE id = $1',
        [existing.id, nextStock, nowIso]
      );

      await client.query(
        `INSERT INTO inventory_movements (
          id, product_id, product_name, type, quantity_delta, reference, actor_name, note, created_at
        ) VALUES ($1, $2, $3, 'adjust', $4, 'ADJ-MANUAL', $5, $6, $7)`,
        [
          `mov_${crypto.randomUUID().slice(0, 8)}`,
          existing.id,
          existing.name,
          params.quantity,
          params.actorName,
          params.note || 'Manual stock count adjustment',
          nowIso,
        ]
      );
    }
  });

  const updatedProduct = (await getProductById(existing.id, true))!;
  const movements = await getMovements(100);
  return { product: updatedProduct, movements };
}

export async function getServiceZones(): Promise<ServiceZone[]> {
  const res = await dbQuery<{
    id: string;
    city: string;
    area_name: string;
    delivery_available: boolean;
    rules_confirmed: boolean;
    charge_paisa: string | number | null;
    min_order_paisa: string | number | null;
    free_delivery_threshold_paisa: string | number | null;
    cutoff_time: string;
    updated_at: Date;
  }>('SELECT * FROM service_zones ORDER BY area_name ASC');

  return res.rows.map((r) => ({
    id: r.id,
    city: r.city,
    areaName: r.area_name,
    deliveryAvailable: Boolean(r.delivery_available),
    rulesConfirmed: Boolean(r.rules_confirmed),
    chargePaisa: r.charge_paisa != null ? Number(r.charge_paisa) : null,
    minOrderPaisa: r.min_order_paisa != null ? Number(r.min_order_paisa) : null,
    freeDeliveryThresholdPaisa:
      r.free_delivery_threshold_paisa != null ? Number(r.free_delivery_threshold_paisa) : null,
    cutoffTime: r.cutoff_time,
    updatedAt: toIso(r.updated_at),
  }));
}

export async function upsertServiceZone(zone: ServiceZone): Promise<void> {
  await dbQuery(
    `INSERT INTO service_zones (
      id, city, area_name, delivery_available, rules_confirmed,
      charge_paisa, min_order_paisa, free_delivery_threshold_paisa, cutoff_time, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (id) DO UPDATE SET
      city = EXCLUDED.city,
      area_name = EXCLUDED.area_name,
      delivery_available = EXCLUDED.delivery_available,
      rules_confirmed = EXCLUDED.rules_confirmed,
      charge_paisa = EXCLUDED.charge_paisa,
      min_order_paisa = EXCLUDED.min_order_paisa,
      free_delivery_threshold_paisa = EXCLUDED.free_delivery_threshold_paisa,
      cutoff_time = EXCLUDED.cutoff_time,
      updated_at = EXCLUDED.updated_at`,
    [
      zone.id,
      zone.city,
      zone.areaName,
      zone.deliveryAvailable,
      zone.rulesConfirmed,
      zone.chargePaisa,
      zone.minOrderPaisa,
      zone.freeDeliveryThresholdPaisa,
      zone.cutoffTime,
      zone.updatedAt,
    ]
  );
  if (zone.rulesConfirmed) {
    await dbQuery(
      `UPDATE store_settings SET delivery_configured = TRUE, updated_at = $1 WHERE id = 'public'`,
      [zone.updatedAt]
    );
  }
}

export async function deleteServiceZone(id: string): Promise<void> {
  await dbQuery('DELETE FROM service_zones WHERE id = $1', [id]);
}

export async function getDeliverySlots(): Promise<DeliverySlot[]> {
  const res = await dbQuery<{
    id: string;
    label: string;
    cutoff_time: string;
    capacity: number;
    is_active: boolean;
  }>('SELECT * FROM delivery_slots ORDER BY id ASC');

  return res.rows.map((r) => ({
    id: r.id,
    label: r.label,
    cutoffTime: r.cutoff_time,
    capacity: Number(r.capacity),
    isActive: Boolean(r.is_active),
  }));
}

export async function upsertDeliverySlot(slot: DeliverySlot): Promise<void> {
  await dbQuery(
    `INSERT INTO delivery_slots (id, label, cutoff_time, capacity, is_active)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE SET
       label = EXCLUDED.label,
       cutoff_time = EXCLUDED.cutoff_time,
       capacity = EXCLUDED.capacity,
       is_active = EXCLUDED.is_active`,
    [slot.id, slot.label, slot.cutoffTime, slot.capacity, slot.isActive]
  );
}

export async function getStoreSettings(): Promise<StoreSettings> {
  const res = await dbQuery<{
    id: string;
    store_name: string;
    hours_configured: boolean;
    delivery_configured: boolean;
    temporarily_closed: boolean;
    closure_reason: string;
    weekly_schedule: StoreSettings['weeklySchedule'];
    holidays: StoreSettings['holidays'];
    updated_at: Date;
  }>("SELECT * FROM store_settings WHERE id = 'public'");

  const r = res.rows[0];
  if (!r) return structuredClone(INITIAL_STORE_SETTINGS);

  return {
    id: r.id,
    storeName: r.store_name || SM_MART_INFO.name,
    hoursConfigured: Boolean(r.hours_configured),
    deliveryConfigured: Boolean(r.delivery_configured),
    temporarilyClosed: Boolean(r.temporarily_closed),
    closureReason: r.closure_reason || '',
    weeklySchedule: Array.isArray(r.weekly_schedule) ? r.weekly_schedule : INITIAL_STORE_SETTINGS.weeklySchedule,
    holidays: Array.isArray(r.holidays) ? r.holidays : [],
    updatedAt: toIso(r.updated_at),
  };
}

export async function updateStoreSettings(settings: StoreSettings): Promise<StoreSettings> {
  await dbQuery(
    `INSERT INTO store_settings (
      id, store_name, hours_configured, delivery_configured,
      temporarily_closed, closure_reason, weekly_schedule, holidays, updated_at
    ) VALUES ('public', $1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)
    ON CONFLICT (id) DO UPDATE SET
      store_name = EXCLUDED.store_name,
      hours_configured = EXCLUDED.hours_configured,
      delivery_configured = EXCLUDED.delivery_configured,
      temporarily_closed = EXCLUDED.temporarily_closed,
      closure_reason = EXCLUDED.closure_reason,
      weekly_schedule = EXCLUDED.weekly_schedule,
      holidays = EXCLUDED.holidays,
      updated_at = EXCLUDED.updated_at`,
    [
      SM_MART_INFO.name,
      settings.hoursConfigured,
      settings.deliveryConfigured,
      settings.temporarilyClosed,
      settings.closureReason,
      JSON.stringify(settings.weeklySchedule),
      JSON.stringify(settings.holidays),
      settings.updatedAt,
    ]
  );
  return settings;
}

export async function getBanners(): Promise<Banner[]> {
  const res = await dbQuery<{
    id: string;
    title: string;
    subtitle: string;
    cta_label: string;
    cta_target: string;
    image_url: string | null;
    is_active: boolean;
  }>('SELECT id, title, subtitle, cta_label, cta_target, image_url, is_active FROM banners ORDER BY display_order ASC');

  return res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    ctaLabel: r.cta_label,
    ctaTarget: r.cta_target,
    imageUrl: r.image_url ?? undefined,
    isActive: Boolean(r.is_active),
  }));
}

export async function upsertBanner(banner: Banner): Promise<void> {
  const existing = await dbQuery<{ image_public_id: string | null; image_url: string | null }>(
    'SELECT image_public_id, image_url FROM banners WHERE id = $1',
    [banner.id]
  );
  const oldPublicId =
    existing.rows[0]?.image_public_id ||
    (existing.rows[0]?.image_url ? extractCloudinaryPublicId(existing.rows[0].image_url) : null);
  const newPublicId = banner.imageUrl ? extractCloudinaryPublicId(banner.imageUrl) : null;

  await dbQuery(
    `INSERT INTO banners (id, title, subtitle, cta_label, cta_target, image_url, image_public_id, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     ON CONFLICT (id) DO UPDATE SET
       title = EXCLUDED.title,
       subtitle = EXCLUDED.subtitle,
       cta_label = EXCLUDED.cta_label,
       cta_target = EXCLUDED.cta_target,
       image_url = EXCLUDED.image_url,
       image_public_id = EXCLUDED.image_public_id,
       is_active = EXCLUDED.is_active,
       updated_at = NOW()`,
    [
      banner.id,
      banner.title,
      banner.subtitle,
      banner.ctaLabel,
      banner.ctaTarget,
      banner.imageUrl ?? null,
      newPublicId,
      banner.isActive,
    ]
  );

  if (oldPublicId && oldPublicId !== newPublicId) {
    void deleteCloudinaryAsset(oldPublicId).catch(() => {});
  }
}

export async function getPromoAnnouncement(): Promise<PromoAnnouncement> {
  const res = await dbQuery<{
    id: string;
    enabled: boolean;
    badge_text: string;
    title: string;
    description: string;
    highlights: string[];
    cta_label: string;
    cta_target: string;
    image_url: string | null;
    updated_at: Date;
  }>('SELECT * FROM promo_announcements LIMIT 1');

  const r = res.rows[0];
  if (!r) return structuredClone(INITIAL_PROMO_ANNOUNCEMENT);

  return {
    id: r.id,
    enabled: Boolean(r.enabled),
    badgeText: r.badge_text,
    title: r.title,
    description: r.description,
    highlights: Array.isArray(r.highlights) ? r.highlights : [],
    ctaLabel: r.cta_label,
    ctaTarget: r.cta_target,
    imageUrl: r.image_url ?? undefined,
    updatedAt: toIso(r.updated_at),
  };
}

export async function updatePromoAnnouncement(promo: PromoAnnouncement): Promise<PromoAnnouncement> {
  const existing = await dbQuery<{ image_public_id: string | null; image_url: string | null }>(
    'SELECT image_public_id, image_url FROM promo_announcements WHERE id = $1',
    [promo.id]
  );
  const oldPublicId =
    existing.rows[0]?.image_public_id ||
    (existing.rows[0]?.image_url ? extractCloudinaryPublicId(existing.rows[0].image_url) : null);
  const newPublicId = promo.imageUrl ? extractCloudinaryPublicId(promo.imageUrl) : null;

  await dbQuery(
    `INSERT INTO promo_announcements (
      id, enabled, badge_text, title, description, highlights, cta_label, cta_target, image_url, image_public_id, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11)
    ON CONFLICT (id) DO UPDATE SET
      enabled = EXCLUDED.enabled,
      badge_text = EXCLUDED.badge_text,
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      highlights = EXCLUDED.highlights,
      cta_label = EXCLUDED.cta_label,
      cta_target = EXCLUDED.cta_target,
      image_url = EXCLUDED.image_url,
      image_public_id = EXCLUDED.image_public_id,
      updated_at = EXCLUDED.updated_at`,
    [
      promo.id,
      promo.enabled,
      promo.badgeText,
      promo.title,
      promo.description,
      JSON.stringify(promo.highlights || []),
      promo.ctaLabel,
      promo.ctaTarget,
      promo.imageUrl ?? null,
      newPublicId,
      promo.updatedAt,
    ]
  );

  if (oldPublicId && oldPublicId !== newPublicId) {
    void deleteCloudinaryAsset(oldPublicId).catch(() => {});
  }
  return promo;
}

export async function getCoupons(): Promise<(Coupon & { ownerUserId?: string })[]> {
  const res = await dbQuery<{
    id: string;
    code: string;
    discount_type: 'percentage' | 'fixed';
    value: string | number;
    min_order_paisa: string | number;
    expires_at: string | null;
    is_active: boolean;
    owner_user_id: string | null;
  }>('SELECT * FROM coupons ORDER BY created_at DESC');

  return res.rows.map((r) => ({
    id: r.id,
    code: r.code,
    discountType: r.discount_type,
    value: Number(r.value),
    minOrderPaisa: Number(r.min_order_paisa),
    expiresAt: r.expires_at ?? undefined,
    isActive: Boolean(r.is_active),
    ownerUserId: r.owner_user_id ?? undefined,
  }));
}

export async function getCouponByCode(
  code: string
): Promise<(Coupon & { ownerUserId?: string }) | null> {
  const res = await dbQuery<{
    id: string;
    code: string;
    discount_type: 'percentage' | 'fixed';
    value: string | number;
    min_order_paisa: string | number;
    expires_at: string | null;
    is_active: boolean;
    owner_user_id: string | null;
  }>('SELECT * FROM coupons WHERE UPPER(code) = $1 LIMIT 1', [code.trim().toUpperCase()]);

  const r = res.rows[0];
  if (!r) return null;
  return {
    id: r.id,
    code: r.code,
    discountType: r.discount_type,
    value: Number(r.value),
    minOrderPaisa: Number(r.min_order_paisa),
    expiresAt: r.expires_at ?? undefined,
    isActive: Boolean(r.is_active),
    ownerUserId: r.owner_user_id ?? undefined,
  };
}

export async function upsertCoupon(coupon: Coupon, ownerUserId?: string): Promise<void> {
  await dbQuery(
    `INSERT INTO coupons (id, code, discount_type, value, min_order_paisa, expires_at, is_active, owner_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (id) DO UPDATE SET
       code = EXCLUDED.code,
       discount_type = EXCLUDED.discount_type,
       value = EXCLUDED.value,
       min_order_paisa = EXCLUDED.min_order_paisa,
       expires_at = EXCLUDED.expires_at,
       is_active = EXCLUDED.is_active`,
    [
      coupon.id,
      coupon.code.toUpperCase(),
      coupon.discountType,
      coupon.value,
      coupon.minOrderPaisa,
      coupon.expiresAt ?? null,
      coupon.isActive,
      ownerUserId ?? null,
    ]
  );
}

export async function getRiders(): Promise<Rider[]> {
  const res = await dbQuery<{
    id: string;
    name: string;
    whatsapp: string;
    vehicle: string;
    is_available: boolean;
  }>('SELECT id, name, whatsapp, vehicle, is_available FROM riders ORDER BY name ASC');

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    whatsapp: r.whatsapp,
    vehicle: r.vehicle,
    isAvailable: Boolean(r.is_available),
  }));
}

export async function upsertRider(rider: Rider): Promise<void> {
  await dbQuery(
    `INSERT INTO riders (id, name, whatsapp, vehicle, is_available)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       whatsapp = EXCLUDED.whatsapp,
       vehicle = EXCLUDED.vehicle,
       is_available = EXCLUDED.is_available`,
    [rider.id, rider.name, rider.whatsapp, rider.vehicle, rider.isAvailable]
  );
}

export async function getReviews(approvedOnly = false): Promise<Review[]> {
  const res = await dbQuery<{
    id: string;
    user_id: string;
    author_name: string;
    product_id: string | null;
    rating: number;
    comment: string;
    is_approved: boolean;
    created_at: Date;
  }>(
    approvedOnly
      ? 'SELECT * FROM reviews WHERE is_approved = TRUE ORDER BY created_at DESC'
      : 'SELECT * FROM reviews ORDER BY created_at DESC'
  );

  return res.rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    authorName: r.author_name,
    productId: r.product_id ?? undefined,
    rating: Number(r.rating),
    comment: r.comment,
    isApproved: Boolean(r.is_approved),
    createdAt: toIso(r.created_at),
  }));
}

export async function createReview(review: Review): Promise<void> {
  await dbQuery(
    `INSERT INTO reviews (id, user_id, author_name, product_id, rating, comment, is_approved, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      review.id,
      review.userId,
      review.authorName,
      review.productId ?? null,
      review.rating,
      review.comment,
      review.isApproved,
      review.createdAt,
    ]
  );
}

export async function moderateReview(id: string, isApproved: boolean): Promise<boolean> {
  const res = await dbQuery('UPDATE reviews SET is_approved = $2 WHERE id = $1 RETURNING id', [
    id,
    isApproved,
  ]);
  return res.rowCount !== null && res.rowCount > 0;
}

export async function getPriceDropAlerts(): Promise<PriceDropAlert[]> {
  const res = await dbQuery<{
    id: string;
    product_id: string;
    product_name: string;
    product_slug: string | null;
    email: string;
    subscribed_price_paisa: string | number;
    status: 'active' | 'notified' | 'triggered';
    triggered_at: Date | null;
    last_notified_price_paisa: string | number | null;
    created_at: Date;
  }>('SELECT a.*, p.slug AS product_slug FROM price_drop_alerts a LEFT JOIN products p ON p.id = a.product_id ORDER BY a.created_at DESC');

  return res.rows.map((r) => ({
    id: r.id,
    productId: r.product_id,
    productName: r.product_name,
    productSlug: r.product_slug ?? '',
    email: r.email,
    subscribedPricePaisa: Number(r.subscribed_price_paisa),
    status: r.status === 'active' ? 'active' : 'notified',
    notifiedAt: r.triggered_at ? toIso(r.triggered_at) : undefined,
    notifiedPricePaisa:
      r.last_notified_price_paisa != null ? Number(r.last_notified_price_paisa) : undefined,
    createdAt: toIso(r.created_at),
  }));
}

export async function savePriceDropAlert(product: Product, email: string) {
  const existing = await getPriceDropAlerts();
  const res = upsertPriceDropAlert(existing, { product, email });
  await dbQuery(
    `INSERT INTO price_drop_alerts (
      id, product_id, product_name, email, subscribed_price_paisa, status, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (product_id, email) DO UPDATE SET
      product_name = EXCLUDED.product_name,
      subscribed_price_paisa = EXCLUDED.subscribed_price_paisa,
      status = EXCLUDED.status`,
    [
      res.alert.id,
      res.alert.productId,
      res.alert.productName,
      res.alert.email,
      res.alert.subscribedPricePaisa,
      res.alert.status,
      res.alert.createdAt,
    ]
  );
  return res;
}

export async function deletePriceDropAlert(productId: string, email: string): Promise<boolean> {
  const res = await dbQuery(
    'DELETE FROM price_drop_alerts WHERE product_id = $1 AND LOWER(email) = $2 RETURNING id',
    [productId, email.trim().toLowerCase()]
  );
  return res.rowCount !== null && res.rowCount > 0;
}

export async function addNewsletterSubscriber(email: string): Promise<void> {
  await dbQuery(
    'INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT (email) DO NOTHING',
    [email.trim().toLowerCase()]
  );
}
