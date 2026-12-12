import crypto from 'node:crypto';
import { dbQuery, withTransaction } from '../db.ts';
import {
  calculateCartSummary,
  formatOrderNumber,
  formatPkr,
  recalculateOrderAfterWeighing,
  selectFefoBatches,
} from '../../lib/commerce.ts';
import {
  calculateOrderPointsEarned,
  LOYALTY_WELCOME_POINTS,
} from '../../lib/loyalty.ts';
import {
  CartItem,
  Coupon,
  GatewayAvailability,
  LoyaltyAccount,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusEvent,
  PaymentMethod,
  PaymentStatus,
  PriceChangeRecord,
  Product,
  ProductBatch,
} from '../../lib/types.ts';
import {
  getCouponByCode,
  getDeliverySlots,
  getProducts,
  getServiceZones,
  getStoreSettings,
} from './catalogRepo.ts';
import { getOrCreateLoyaltyAccount } from './userRepo.ts';

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

async function hydrateOrders(
  orderRows: Array<{
    id: string;
    order_number: string;
    user_id: string;
    is_guest: boolean;
    customer_name: string;
    whatsapp: string;
    email: string;
    city: string;
    area_id: string;
    area_name: string;
    full_address: string;
    delivery_instructions: string;
    delivery_date: string;
    delivery_slot_id: string;
    delivery_slot_label: string;
    subtotal_paisa: string | number;
    discount_paisa: string | number;
    delivery_fee_paisa: string | number;
    delivery_fee_confirmed: boolean;
    estimated_total_paisa: string | number;
    final_total_paisa: string | number;
    coupon_code: string | null;
    status: OrderStatus;
    payment_method: PaymentMethod;
    payment_status: PaymentStatus;
    rider_id: string | null;
    rider_name: string | null;
    cod_collected_paisa: string | number | null;
    delivery_note: string | null;
    failed_delivery_reason: string | null;
    substitution_approved: boolean;
    cancellation_requested: boolean;
    return_requested: boolean;
    return_reason: string | null;
    loyalty_points_earned: number | null;
    loyalty_points_reversed: boolean;
    order_source: 'storefront' | 'whatsapp';
    price_change_history: PriceChangeRecord[];
    created_at: Date;
    updated_at: Date;
  }>
): Promise<Order[]> {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => o.id);

  const [itemsRes, histRes] = await Promise.all([
    dbQuery<{
      id: string;
      order_id: string;
      product_id: string;
      product_name: string;
      sku: string;
      unit: OrderItem['unit'];
      product_type: OrderItem['productType'];
      variant_label: string;
      unit_price_paisa: string | number;
      ordered_quantity: string | number;
      estimated_weight_grams: number | null;
      actual_weight_grams: number | null;
      estimated_line_total_paisa: string | number;
      final_line_total_paisa: string | number;
      picked: boolean;
      unavailable: boolean;
      substitute_product_name: string | null;
      substitute_unit_price_paisa: string | number | null;
    }>('SELECT * FROM order_items WHERE order_id = ANY($1::text[])', [orderIds]),
    dbQuery<{
      order_id: string;
      status: OrderStatus;
      note: string;
      actor: string;
      created_at: Date;
    }>(
      'SELECT order_id, status, note, actor, created_at FROM order_status_history WHERE order_id = ANY($1::text[]) ORDER BY created_at ASC',
      [orderIds]
    ),
  ]);

  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const r of itemsRes.rows) {
    const list = itemsByOrder.get(r.order_id) || [];
    list.push({
      id: r.id,
      productId: r.product_id,
      productName: r.product_name,
      sku: r.sku,
      unit: r.unit,
      productType: r.product_type,
      variantLabel: r.variant_label,
      unitPricePaisa: Number(r.unit_price_paisa),
      orderedQuantity: Number(r.ordered_quantity),
      estimatedWeightGrams: r.estimated_weight_grams ?? undefined,
      actualWeightGrams: r.actual_weight_grams ?? undefined,
      estimatedLineTotalPaisa: Number(r.estimated_line_total_paisa),
      finalLineTotalPaisa: Number(r.final_line_total_paisa),
      picked: Boolean(r.picked),
      unavailable: Boolean(r.unavailable),
      substituteProductName: r.substitute_product_name ?? undefined,
      substituteUnitPricePaisa:
        r.substitute_unit_price_paisa != null ? Number(r.substitute_unit_price_paisa) : undefined,
    });
    itemsByOrder.set(r.order_id, list);
  }

  const histByOrder = new Map<string, OrderStatusEvent[]>();
  for (const h of histRes.rows) {
    const list = histByOrder.get(h.order_id) || [];
    list.push({
      status: h.status,
      note: h.note,
      actor: h.actor,
      timestamp: toIso(h.created_at),
    });
    histByOrder.set(h.order_id, list);
  }

  return orderRows.map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    userId: o.user_id,
    isGuest: Boolean(o.is_guest),
    customerName: o.customer_name,
    whatsapp: o.whatsapp,
    email: o.email,
    city: o.city,
    areaId: o.area_id,
    areaName: o.area_name,
    fullAddress: o.full_address,
    deliveryInstructions: o.delivery_instructions,
    deliveryDate: o.delivery_date,
    deliverySlotId: o.delivery_slot_id,
    deliverySlotLabel: o.delivery_slot_label,
    items: itemsByOrder.get(o.id) || [],
    subtotalPaisa: Number(o.subtotal_paisa),
    discountPaisa: Number(o.discount_paisa),
    deliveryFeePaisa: Number(o.delivery_fee_paisa),
    deliveryFeeConfirmed: Boolean(o.delivery_fee_confirmed),
    estimatedTotalPaisa: Number(o.estimated_total_paisa),
    finalTotalPaisa: Number(o.final_total_paisa),
    couponCode: o.coupon_code ?? undefined,
    status: o.status,
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    riderId: o.rider_id ?? undefined,
    riderName: o.rider_name ?? undefined,
    codCollectedPaisa: o.cod_collected_paisa != null ? Number(o.cod_collected_paisa) : undefined,
    deliveryNote: o.delivery_note ?? undefined,
    failedDeliveryReason: o.failed_delivery_reason ?? undefined,
    substitutionApproved: Boolean(o.substitution_approved),
    cancellationRequested: Boolean(o.cancellation_requested),
    returnRequested: Boolean(o.return_requested),
    returnReason: o.return_reason ?? undefined,
    loyaltyPointsEarned: o.loyalty_points_earned ?? undefined,
    loyaltyPointsReversed: Boolean(o.loyalty_points_reversed),
    orderSource: o.order_source,
    statusHistory: histByOrder.get(o.id) || [],
    priceChangeHistory: Array.isArray(o.price_change_history) ? o.price_change_history : [],
    createdAt: toIso(o.created_at),
    updatedAt: toIso(o.updated_at),
  }));
}

export async function getAllOrders(): Promise<Order[]> {
  const res = await dbQuery('SELECT * FROM orders ORDER BY created_at DESC LIMIT 500');
  return hydrateOrders(res.rows as never[]);
}

export async function getOrdersForUser(userId: string, email?: string): Promise<Order[]> {
  const res = email
    ? await dbQuery(
        'SELECT * FROM orders WHERE user_id = $1 OR (email <> \'\' AND LOWER(email) = $2) ORDER BY created_at DESC',
        [userId, email.toLowerCase()]
      )
    : await dbQuery('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC', [userId]);
  return hydrateOrders(res.rows as never[]);
}

export async function getOrderByNumber(orderNumber: string): Promise<Order | null> {
  const res = await dbQuery('SELECT * FROM orders WHERE UPPER(order_number) = $1 LIMIT 1', [
    orderNumber.toUpperCase(),
  ]);
  const list = await hydrateOrders(res.rows as never[]);
  return list[0] || null;
}

export async function getOrderById(id: string): Promise<Order | null> {
  const res = await dbQuery('SELECT * FROM orders WHERE id = $1 LIMIT 1', [id]);
  const list = await hydrateOrders(res.rows as never[]);
  return list[0] || null;
}

export async function placeOrderTransactional(params: {
  sessionUserId?: string;
  sessionUserName?: string;
  customerName: string;
  whatsapp: string;
  email?: string;
  city: string;
  areaId: string;
  fullAddress: string;
  deliveryInstructions: string;
  deliveryDate: string;
  deliverySlotId: string;
  paymentMethod: PaymentMethod;
  couponCode?: string;
  orderSource: 'storefront' | 'whatsapp';
  items: Array<{
    productId: string;
    variantId?: string;
    variantLabel: string;
    unitPricePaisa: number;
    quantity: number;
    estimatedWeightGrams?: number;
  }>;
  gateways: GatewayAvailability;
}): Promise<
  | { ok: true; order: Order; loyalty?: LoyaltyAccount }
  | { ok: false; status: number; error: string }
> {
  const settings = await getStoreSettings();
  if (settings.temporarilyClosed) {
    return {
      ok: false,
      status: 400,
      error: settings.closureReason || 'SM MART is temporarily closed for new orders.',
    };
  }

  if (!params.gateways[params.paymentMethod].enabled) {
    return {
      ok: false,
      status: 400,
      error: `${params.gateways[params.paymentMethod].label} is currently disabled until live merchant credentials are configured.`,
    };
  }

  const [zones, slots, allProducts] = await Promise.all([
    getServiceZones(),
    getDeliverySlots(),
    getProducts(true),
  ]);

  const zone = zones.find((z) => z.id === params.areaId);
  if (!zone || !zone.deliveryAvailable) {
    return {
      ok: false,
      status: 400,
      error: 'Delivery is not currently available in the selected area.',
    };
  }

  const slot = slots.find((s) => s.id === params.deliverySlotId && s.isActive);
  if (!slot) {
    return { ok: false, status: 400, error: 'Selected delivery time slot is unavailable.' };
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  let coupon: (Coupon & { ownerUserId?: string }) | null = null;
  if (params.couponCode) {
    coupon = await getCouponByCode(params.couponCode);
    if (coupon) {
      if (coupon.ownerUserId && coupon.ownerUserId !== params.sessionUserId) {
        return {
          ok: false,
          status: 403,
          error: 'This loyalty voucher belongs to a different SM MART customer account.',
        };
      }
      if (!coupon.isActive) {
        return {
          ok: false,
          status: 400,
          error: `Coupon ${coupon.code} is inactive or has already been redeemed.`,
        };
      }
      if (coupon.expiresAt && coupon.expiresAt < todayIso) {
        return {
          ok: false,
          status: 400,
          error: `Coupon ${coupon.code} has expired.`,
        };
      }
    }
  }

  const productMap = new Map<string, Product>(allProducts.map((p) => [p.id, p]));
  const nowIso = new Date().toISOString();
  const actorName = params.sessionUserName || params.customerName;

  // Execute stock checks, FEFO allocation, order sequence, and inserts in an ACID transaction
  const txResult = await withTransaction(async (client) => {
    const validatedCartItems: CartItem[] = [];
    const orderItems: OrderItem[] = [];
    const stockUpdates: Array<{
      productId: string;
      productName: string;
      nextStock: number;
      deductQty: number;
      batchDeductions: Array<{ batchId: string; quantity: number }>;
    }> = [];

    for (const reqItem of params.items) {
      const prodRow = await client.query<{ available_stock: string | number; is_active: boolean; name: string }>(
        'SELECT available_stock, is_active, name FROM products WHERE id = $1 FOR UPDATE',
        [reqItem.productId]
      );
      const product = productMap.get(reqItem.productId);
      if (!prodRow.rows[0] || !prodRow.rows[0].is_active || !product) {
        return {
          ok: false as const,
          status: 400,
          error: `Product ${reqItem.productId} is no longer available.`,
        };
      }

      const liveAvailableStock = Number(prodRow.rows[0].available_stock);
      if (liveAvailableStock < reqItem.quantity) {
        return {
          ok: false as const,
          status: 400,
          error: `Insufficient stock for ${product.name}. Only ${liveAvailableStock} left.`,
        };
      }

      const batchRows = await client.query<{
        id: string;
        product_id: string;
        batch_number: string;
        expiry_date: string | null;
        quantity: string | number;
        damaged_quantity: string | number;
        unit_cost_paisa: string | number;
        received_at: Date;
      }>('SELECT * FROM product_batches WHERE product_id = $1 FOR UPDATE', [product.id]);

      const productBatches: ProductBatch[] = batchRows.rows.map((b) => ({
        id: b.id,
        productId: b.product_id,
        batchNumber: b.batch_number,
        expiryDate: b.expiry_date ?? undefined,
        quantity: Number(b.quantity),
        damagedQuantity: Number(b.damaged_quantity),
        unitCostPaisa: Number(b.unit_cost_paisa),
        receivedAt: toIso(b.received_at),
      }));

      const fefo = selectFefoBatches(productBatches, reqItem.quantity, todayIso);
      if (fefo.shortfall > 0) {
        return {
          ok: false as const,
          status: 400,
          error:
            fefo.blockedExpiredQty > 0
              ? `${product.name} cannot be ordered because available batches are expired and blocked.`
              : `Insufficient active batch stock for ${product.name}.`,
        };
      }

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

      stockUpdates.push({
        productId: product.id,
        productName: product.name,
        nextStock: Math.max(0, Number((liveAvailableStock - reqItem.quantity).toFixed(2))),
        deductQty: reqItem.quantity,
        batchDeductions: fefo.allocated.map((a) => ({
          batchId: a.batchId,
          quantity: a.quantity,
        })),
      });
    }

    const summary = calculateCartSummary(validatedCartItems, coupon, zone, settings);
    if (!summary.meetsMinimumOrder && summary.minOrderPaisa !== null) {
      return {
        ok: false as const,
        status: 400,
        error: `Minimum order of ${formatPkr(summary.minOrderPaisa)} is required for ${zone.areaName}.`,
      };
    }

    const seqRes = await client.query<{ seq: string }>(
      "SELECT nextval('order_number_seq')::text AS seq"
    );
    const seqNum = Number(seqRes.rows[0].seq);
    const orderNumber = formatOrderNumber(seqNum, new Date().getFullYear());

    // Apply stock deductions & inventory movements
    for (const upd of stockUpdates) {
      await client.query('UPDATE products SET available_stock = $2, updated_at = $3 WHERE id = $1', [
        upd.productId,
        upd.nextStock,
        nowIso,
      ]);
      for (const alloc of upd.batchDeductions) {
        await client.query(
          'UPDATE product_batches SET quantity = GREATEST(0, quantity - $2) WHERE id = $1',
          [alloc.batchId, alloc.quantity]
        );
      }
      await client.query(
        `INSERT INTO inventory_movements (
          id, product_id, product_name, type, quantity_delta, reference, actor_name, note, created_at
        ) VALUES ($1, $2, $3, 'deduct', $4, $5, $6, 'Order placed & FEFO stock allocated', $7)`,
        [
          `mov_${crypto.randomUUID().slice(0, 8)}`,
          upd.productId,
          upd.productName,
          -upd.deductQty,
          orderNumber,
          actorName,
          nowIso,
        ]
      );
    }

    // Consume single-use loyalty voucher if applied cleanly
    if (coupon && !summary.couponError && coupon.ownerUserId) {
      await client.query(
        `UPDATE loyalty_vouchers
         SET status = 'used', used_order_number = $2
         WHERE UPPER(code) = $1 AND user_id = $3 AND status = 'active'`,
        [coupon.code.toUpperCase(), orderNumber, coupon.ownerUserId]
      );
      await client.query('UPDATE coupons SET is_active = FALSE WHERE UPPER(code) = $1', [
        coupon.code.toUpperCase(),
      ]);
    }

    // Award loyalty points for authenticated customer
    let earnedPoints = 0;
    if (params.sessionUserId) {
      const loyRes = await client.query<{
        points_balance: number;
        lifetime_earned: number;
      }>('SELECT points_balance, lifetime_earned FROM loyalty_accounts WHERE user_id = $1 FOR UPDATE', [
        params.sessionUserId,
      ]);
      let currentBalance = LOYALTY_WELCOME_POINTS;
      let currentLifetime = LOYALTY_WELCOME_POINTS;
      if (!loyRes.rows[0]) {
        await client.query(
          `INSERT INTO loyalty_accounts (
            user_id, points_balance, lifetime_earned, lifetime_redeemed, profile_bonus_claimed, preferred_area_id, updated_at
          ) VALUES ($1, $2, $2, 0, FALSE, $3, $4) ON CONFLICT (user_id) DO NOTHING`,
          [params.sessionUserId, LOYALTY_WELCOME_POINTS, zone.id, nowIso]
        );
      } else {
        currentBalance = Number(loyRes.rows[0].points_balance);
        currentLifetime = Number(loyRes.rows[0].lifetime_earned);
      }

      earnedPoints = calculateOrderPointsEarned(
        Math.max(0, summary.subtotalPaisa - summary.discountPaisa),
        currentLifetime
      );
      if (earnedPoints > 0) {
        const nextBalance = currentBalance + earnedPoints;
        const nextLifetime = currentLifetime + earnedPoints;
        await client.query(
          `UPDATE loyalty_accounts
           SET points_balance = $2, lifetime_earned = $3, updated_at = $4
           WHERE user_id = $1`,
          [params.sessionUserId, nextBalance, nextLifetime, nowIso]
        );
        await client.query(
          `INSERT INTO loyalty_transactions (
            id, user_id, type, points_delta, balance_after, description, reference, created_at
          ) VALUES ($1, $2, 'earn_order', $3, $4, $5, $6, $7)`,
          [
            `ltx_${crypto.randomUUID().slice(0, 8)}`,
            params.sessionUserId,
            earnedPoints,
            nextBalance,
            `Earned from order ${orderNumber} (${formatPkr(summary.subtotalPaisa - summary.discountPaisa)})`,
            orderNumber,
            nowIso,
          ]
        );
      }
    }

    const orderId = `ord_${crypto.randomUUID().slice(0, 10)}`;
    const userId = params.sessionUserId || `guest_${crypto.randomUUID().slice(0, 8)}`;
    const isGuest = !params.sessionUserId;
    const paymentStatus: PaymentStatus =
      params.paymentMethod === 'bank_transfer' ? 'awaiting_whatsapp_confirmation' : 'pending';
    const initialNote =
      params.orderSource === 'whatsapp'
        ? 'WhatsApp checkout order placed and queued for SM MART Haroonabad confirmation.'
        : params.paymentMethod === 'bank_transfer'
          ? 'Order placed. Bank transfer confirmation pending via SM MART WhatsApp (0334-8472472).'
          : 'Order placed and queued for SM MART Haroonabad store confirmation.';

    await client.query(
      `INSERT INTO orders (
        id, order_number, user_id, is_guest, customer_name, whatsapp, email,
        city, area_id, area_name, full_address, delivery_instructions,
        delivery_date, delivery_slot_id, delivery_slot_label,
        subtotal_paisa, discount_paisa, delivery_fee_paisa, delivery_fee_confirmed,
        estimated_total_paisa, final_total_paisa, coupon_code,
        status, payment_method, payment_status,
        loyalty_points_earned, order_source, price_change_history,
        created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21, $22,
        'new_order', $23, $24,
        $25, $26, '[]'::jsonb,
        $27, $27
      )`,
      [
        orderId,
        orderNumber,
        userId,
        isGuest,
        params.customerName,
        params.whatsapp,
        params.email || '',
        params.city,
        zone.id,
        zone.areaName,
        params.fullAddress,
        params.deliveryInstructions,
        params.deliveryDate,
        slot.id,
        slot.label,
        summary.subtotalPaisa,
        summary.discountPaisa,
        summary.deliveryFeePaisa,
        summary.deliveryFeeConfirmed,
        summary.totalPaisa,
        summary.totalPaisa,
        coupon && !summary.couponError ? coupon.code : null,
        params.paymentMethod,
        paymentStatus,
        earnedPoints > 0 ? earnedPoints : null,
        params.orderSource,
        nowIso,
      ]
    );

    for (const oi of orderItems) {
      await client.query(
        `INSERT INTO order_items (
          id, order_id, product_id, product_name, sku, unit, product_type,
          variant_label, unit_price_paisa, ordered_quantity, estimated_weight_grams,
          estimated_line_total_paisa, final_line_total_paisa, picked
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, FALSE)`,
        [
          oi.id,
          orderId,
          oi.productId,
          oi.productName,
          oi.sku,
          oi.unit,
          oi.productType,
          oi.variantLabel,
          oi.unitPricePaisa,
          oi.orderedQuantity,
          oi.estimatedWeightGrams ?? null,
          oi.estimatedLineTotalPaisa,
          oi.finalLineTotalPaisa,
        ]
      );
    }

    await client.query(
      `INSERT INTO order_status_history (id, order_id, status, note, actor, created_at)
       VALUES ($1, $2, 'new_order', $3, $4, $5)`,
      [`osh_${crypto.randomUUID().slice(0, 8)}`, orderId, initialNote, actorName, nowIso]
    );

    await client.query(
      `INSERT INTO delivery_info (
        id, order_id, zone_id, slot_id, delivery_date, full_address, instructions, status, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'scheduled', $8)`,
      [
        `del_${crypto.randomUUID().slice(0, 8)}`,
        orderId,
        zone.id,
        slot.id,
        params.deliveryDate,
        params.fullAddress,
        params.deliveryInstructions,
        nowIso,
      ]
    );

    return { ok: true as const, orderId };
  });

  if (txResult.ok === false) {
    return txResult;
  }

  const createdOrder = (await getOrderById(txResult.orderId))!;
  const loyalty = params.sessionUserId
    ? await getOrCreateLoyaltyAccount(params.sessionUserId, zone.id)
    : undefined;
  return { ok: true, order: createdOrder, loyalty };
}

export async function applyCustomerOrderAction(params: {
  order: Order;
  action: 'request_cancel' | 'approve_price_change' | 'request_return';
  reason?: string;
}): Promise<Order> {
  const { order, action, reason } = params;
  const nowIso = new Date().toISOString();

  await withTransaction(async (client) => {
    if (action === 'request_cancel' && !['delivered', 'cancelled', 'refunded'].includes(order.status)) {
      await client.query(
        'UPDATE orders SET cancellation_requested = TRUE, updated_at = $2 WHERE id = $1',
        [order.id, nowIso]
      );
      await client.query(
        `INSERT INTO order_status_history (id, order_id, status, note, actor, created_at)
         VALUES ($1, $2, $3, 'Customer requested order cancellation.', 'Customer', $4)`,
        [`osh_${crypto.randomUUID().slice(0, 8)}`, order.id, order.status, nowIso]
      );
    } else if (action === 'approve_price_change') {
      const updatedHistory = order.priceChangeHistory.map((p) => ({
        ...p,
        approvedByCustomer: true,
      }));
      await client.query(
        `UPDATE orders
         SET substitution_approved = TRUE, price_change_history = $2::jsonb, updated_at = $3
         WHERE id = $1`,
        [order.id, JSON.stringify(updatedHistory), nowIso]
      );
      await client.query(
        `INSERT INTO order_status_history (id, order_id, status, note, actor, created_at)
         VALUES ($1, $2, $3, 'Customer approved updated weight / substitution total.', 'Customer', $4)`,
        [`osh_${crypto.randomUUID().slice(0, 8)}`, order.id, order.status, nowIso]
      );
    } else if (action === 'request_return' && order.status === 'delivered') {
      await client.query(
        `UPDATE orders SET return_requested = TRUE, return_reason = $2, updated_at = $3 WHERE id = $1`,
        [order.id, reason || 'Quality or packaging issue', nowIso]
      );
    }
  });

  return (await getOrderById(order.id))!;
}

export async function applyAdminOrderPicking(params: {
  order: Order;
  updates: Array<{
    itemId: string;
    picked: boolean;
    actualWeightGrams?: number;
    unavailable?: boolean;
    substituteProductName?: string;
    substituteUnitPricePaisa?: number;
  }>;
  nextStatus: OrderStatus;
  note?: string;
  actorName: string;
}): Promise<{ order: Order; requiresPrepaidAuthorization: boolean }> {
  const nowIso = new Date().toISOString();
  const result = recalculateOrderAfterWeighing(params.order, params.updates, nowIso);
  const nextPriceHistory = result.priceChangeRecord
    ? [...params.order.priceChangeHistory, result.priceChangeRecord]
    : params.order.priceChangeHistory;

  const historyNote = result.requiresPrepaidAuthorization
    ? 'Actual weight exceeded prepaid total — separate authorization required before charging extra.'
    : params.note || 'Picking & weighing updated by store staff.';

  await withTransaction(async (client) => {
    for (const item of result.items) {
      await client.query(
        `UPDATE order_items
         SET picked = $2, actual_weight_grams = $3, unavailable = $4,
             substitute_product_name = $5, substitute_unit_price_paisa = $6,
             final_line_total_paisa = $7
         WHERE id = $1 AND order_id = $8`,
        [
          item.id,
          item.picked,
          item.actualWeightGrams ?? null,
          Boolean(item.unavailable),
          item.substituteProductName ?? null,
          item.substituteUnitPricePaisa ?? null,
          item.finalLineTotalPaisa,
          params.order.id,
        ]
      );
    }

    await client.query(
      `UPDATE orders
       SET subtotal_paisa = $2, final_total_paisa = $3, status = $4,
           price_change_history = $5::jsonb, updated_at = $6
       WHERE id = $1`,
      [
        params.order.id,
        result.subtotalPaisa,
        result.finalTotalPaisa,
        params.nextStatus,
        JSON.stringify(nextPriceHistory),
        nowIso,
      ]
    );

    await client.query(
      `INSERT INTO order_status_history (id, order_id, status, note, actor, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        `osh_${crypto.randomUUID().slice(0, 8)}`,
        params.order.id,
        params.nextStatus,
        historyNote,
        params.actorName,
        nowIso,
      ]
    );
  });

  const updated = (await getOrderById(params.order.id))!;
  return { order: updated, requiresPrepaidAuthorization: result.requiresPrepaidAuthorization };
}

export async function applyAdminOrderStatus(params: {
  order: Order;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  riderId?: string;
  riderName?: string;
  codCollectedPaisa?: number;
  deliveryNote?: string;
  failedDeliveryReason?: string;
  note?: string;
  actorName: string;
}): Promise<Order> {
  const nowIso = new Date().toISOString();
  const { order } = params;
  const wasAlreadyCancelled =
    order.status === 'cancelled' || order.statusHistory.some((h) => h.status === 'cancelled');

  const nextStatus = params.status ?? order.status;
  const nextPaymentStatus =
    params.codCollectedPaisa !== undefined
      ? 'cod_collected'
      : params.paymentStatus ?? order.paymentStatus;
  const nextRiderId =
    params.riderId !== undefined ? (params.riderId === '' ? null : params.riderId) : order.riderId ?? null;
  const nextRiderName =
    params.riderId !== undefined ? (params.riderId === '' ? null : params.riderName ?? null) : order.riderName ?? null;
  const nextCod =
    params.codCollectedPaisa !== undefined ? params.codCollectedPaisa : order.codCollectedPaisa ?? null;
  const nextDeliveryNote =
    params.deliveryNote !== undefined ? params.deliveryNote : order.deliveryNote ?? null;
  const nextFailedReason =
    params.failedDeliveryReason !== undefined
      ? params.failedDeliveryReason
      : order.failedDeliveryReason ?? null;

  await withTransaction(async (client) => {
    let pointsReversed = Boolean(order.loyaltyPointsReversed);

    if (params.status === 'cancelled' && !wasAlreadyCancelled) {
      for (const item of order.items) {
        const pRes = await client.query<{ available_stock: string | number; name: string }>(
          'SELECT available_stock, name FROM products WHERE id = $1 FOR UPDATE',
          [item.productId]
        );
        if (pRes.rows[0]) {
          const nextStock = Number(
            (Number(pRes.rows[0].available_stock) + item.orderedQuantity).toFixed(2)
          );
          await client.query(
            'UPDATE products SET available_stock = $2, updated_at = $3 WHERE id = $1',
            [item.productId, nextStock, nowIso]
          );
          await client.query(
            `INSERT INTO inventory_movements (
              id, product_id, product_name, type, quantity_delta, reference, actor_name, note, created_at
            ) VALUES ($1, $2, $3, 'restore', $4, $5, $6, 'Stock restored on order cancellation', $7)`,
            [
              `mov_${crypto.randomUUID().slice(0, 8)}`,
              item.productId,
              pRes.rows[0].name,
              item.orderedQuantity,
              order.orderNumber,
              params.actorName,
              nowIso,
            ]
          );
        }
      }

      if (
        order.loyaltyPointsEarned &&
        order.loyaltyPointsEarned > 0 &&
        !order.loyaltyPointsReversed &&
        !order.isGuest
      ) {
        const loyRes = await client.query<{ points_balance: number }>(
          'SELECT points_balance FROM loyalty_accounts WHERE user_id = $1 FOR UPDATE',
          [order.userId]
        );
        if (loyRes.rows[0]) {
          const bal = Number(loyRes.rows[0].points_balance);
          const deduct = Math.min(bal, order.loyaltyPointsEarned);
          if (deduct > 0) {
            const nextBal = bal - deduct;
            await client.query(
              'UPDATE loyalty_accounts SET points_balance = $2, updated_at = $3 WHERE user_id = $1',
              [order.userId, nextBal, nowIso]
            );
            await client.query(
              `INSERT INTO loyalty_transactions (
                id, user_id, type, points_delta, balance_after, description, reference, created_at
              ) VALUES ($1, $2, 'adjust', $3, $4, $5, $6, $7)`,
              [
                `ltx_${crypto.randomUUID().slice(0, 8)}`,
                order.userId,
                -deduct,
                nextBal,
                `Points reversed for cancelled order ${order.orderNumber}`,
                order.orderNumber,
                nowIso,
              ]
            );
          }
          pointsReversed = true;
        }
      }
    }

    await client.query(
      `UPDATE orders
       SET status = $2, payment_status = $3, rider_id = $4, rider_name = $5,
           cod_collected_paisa = $6, delivery_note = $7, failed_delivery_reason = $8,
           loyalty_points_reversed = $9, updated_at = $10
       WHERE id = $1`,
      [
        order.id,
        nextStatus,
        nextPaymentStatus,
        nextRiderId,
        nextRiderName,
        nextCod,
        nextDeliveryNote,
        nextFailedReason,
        pointsReversed,
        nowIso,
      ]
    );

    await client.query(
      `UPDATE delivery_info
       SET rider_id = $2,
           status = $3,
           dispatched_at = CASE WHEN $3 = 'out_for_delivery' AND dispatched_at IS NULL THEN $4::timestamptz ELSE dispatched_at END,
           delivered_at = CASE WHEN $3 = 'delivered' AND delivered_at IS NULL THEN $4::timestamptz ELSE delivered_at END,
           updated_at = $4::timestamptz
       WHERE order_id = $1`,
      [order.id, nextRiderId, nextStatus, nowIso]
    );

    await client.query(
      `INSERT INTO order_status_history (id, order_id, status, note, actor, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        `osh_${crypto.randomUUID().slice(0, 8)}`,
        order.id,
        nextStatus,
        params.note || `Order updated to ${nextStatus.replace(/_/g, ' ')}.`,
        params.actorName,
        nowIso,
      ]
    );
  });

  return (await getOrderById(order.id))!;
}
