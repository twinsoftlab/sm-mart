import crypto from 'node:crypto';
import { dbQuery, withTransaction } from '../db.ts';
import { CartItem } from '../../lib/types.ts';

async function getOrCreateCartId(params: { userId?: string; guestToken?: string }): Promise<string> {
  if (params.userId) {
    const existing = await dbQuery<{ id: string }>(
      'SELECT id FROM shopping_carts WHERE user_id = $1 LIMIT 1',
      [params.userId]
    );
    if (existing.rows[0]) return existing.rows[0].id;
    const id = `cart_${crypto.randomUUID().slice(0, 10)}`;
    await dbQuery(
      `INSERT INTO shopping_carts (id, user_id, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()`,
      [id, params.userId]
    );
    const created = await dbQuery<{ id: string }>(
      'SELECT id FROM shopping_carts WHERE user_id = $1 LIMIT 1',
      [params.userId]
    );
    return created.rows[0].id;
  }

  if (params.guestToken) {
    const existing = await dbQuery<{ id: string }>(
      'SELECT id FROM shopping_carts WHERE guest_token = $1 LIMIT 1',
      [params.guestToken]
    );
    if (existing.rows[0]) return existing.rows[0].id;
    const id = `cart_${crypto.randomUUID().slice(0, 10)}`;
    await dbQuery(
      `INSERT INTO shopping_carts (id, guest_token, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (guest_token) DO UPDATE SET updated_at = NOW()`,
      [id, params.guestToken]
    );
    const created = await dbQuery<{ id: string }>(
      'SELECT id FROM shopping_carts WHERE guest_token = $1 LIMIT 1',
      [params.guestToken]
    );
    return created.rows[0].id;
  }

  throw new Error('Either userId or guestToken is required for shopping cart.');
}

export async function getCartItems(params: {
  userId?: string;
  guestToken?: string;
}): Promise<{ items: CartItem[]; couponCode: string | null }> {
  if (!params.userId && !params.guestToken) {
    return { items: [], couponCode: null };
  }

  const cartRes = await dbQuery<{ id: string; coupon_code: string | null }>(
    params.userId
      ? 'SELECT id, coupon_code FROM shopping_carts WHERE user_id = $1 LIMIT 1'
      : 'SELECT id, coupon_code FROM shopping_carts WHERE guest_token = $1 LIMIT 1',
    [params.userId || params.guestToken]
  );

  const cart = cartRes.rows[0];
  if (!cart) return { items: [], couponCode: null };

  const itemsRes = await dbQuery<{
    line_id: string;
    product_id: string;
    variant_id: string | null;
    variant_label: string;
    unit_price_paisa: string | number;
    quantity: string | number;
    estimated_weight_grams: number | null;
    product_name: string;
    product_slug: string;
    sku: string;
    category_id: string;
    unit: CartItem['unit'];
    product_type: CartItem['productType'];
    image_url: string | null;
  }>(
    `SELECT ci.line_id, ci.product_id, ci.variant_id, ci.variant_label,
            ci.unit_price_paisa, ci.quantity, ci.estimated_weight_grams,
            p.name AS product_name, p.slug AS product_slug, p.sku,
            p.category_id, p.unit, p.product_type,
            (SELECT url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     WHERE ci.cart_id = $1 AND p.is_active = TRUE
     ORDER BY ci.created_at ASC`,
    [cart.id]
  );

  return {
    items: itemsRes.rows.map((r) => ({
      id: r.line_id,
      productId: r.product_id,
      productName: r.product_name,
      productSlug: r.product_slug,
      sku: r.sku,
      imageUrl: r.image_url ?? undefined,
      categoryId: r.category_id,
      unit: r.unit,
      productType: r.product_type,
      variantId: r.variant_id ?? undefined,
      variantLabel: r.variant_label,
      unitPricePaisa: Number(r.unit_price_paisa),
      quantity: Number(r.quantity),
      estimatedWeightGrams: r.estimated_weight_grams ?? undefined,
    })),
    couponCode: cart.coupon_code,
  };
}

export async function replaceCartItems(
  params: { userId?: string; guestToken?: string },
  items: CartItem[],
  couponCode?: string | null
): Promise<CartItem[]> {
  const cartId = await getOrCreateCartId(params);

  await withTransaction(async (client) => {
    await client.query(
      'UPDATE shopping_carts SET coupon_code = $2, updated_at = NOW() WHERE id = $1',
      [cartId, couponCode ?? null]
    );
    await client.query('DELETE FROM cart_items WHERE cart_id = $1', [cartId]);

    for (const item of items) {
      await client.query(
        `INSERT INTO cart_items (
          id, cart_id, line_id, product_id, variant_id, variant_label,
          unit_price_paisa, quantity, estimated_weight_grams
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (cart_id, line_id) DO UPDATE SET
          quantity = EXCLUDED.quantity,
          unit_price_paisa = EXCLUDED.unit_price_paisa,
          updated_at = NOW()`,
        [
          `ci_${crypto.randomUUID().slice(0, 10)}`,
          cartId,
          item.id,
          item.productId,
          item.variantId ?? null,
          item.variantLabel,
          item.unitPricePaisa,
          item.quantity,
          item.estimatedWeightGrams ?? null,
        ]
      );
    }
  });

  const updated = await getCartItems(params);
  return updated.items;
}

export async function clearPersistentCart(params: {
  userId?: string;
  guestToken?: string;
}): Promise<void> {
  if (!params.userId && !params.guestToken) return;
  const cartRes = await dbQuery<{ id: string }>(
    params.userId
      ? 'SELECT id FROM shopping_carts WHERE user_id = $1 LIMIT 1'
      : 'SELECT id FROM shopping_carts WHERE guest_token = $1 LIMIT 1',
    [params.userId || params.guestToken]
  );
  if (cartRes.rows[0]) {
    await dbQuery('DELETE FROM cart_items WHERE cart_id = $1', [cartRes.rows[0].id]);
    await dbQuery('UPDATE shopping_carts SET coupon_code = NULL, updated_at = NOW() WHERE id = $1', [
      cartRes.rows[0].id,
    ]);
  }
}
