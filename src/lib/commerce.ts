import {
  CartItem,
  Coupon,
  Order,
  OrderItem,
  PriceChangeRecord,
  Product,
  ProductBatch,
  ProductUnit,
  ServiceZone,
  SM_MART_INFO,
  StoreSettings,
} from './types.js';

/**
 * Formats an integer paisa amount into Pakistani Rupees (Rs.)
 */
export function formatPkr(paisa: number): string {
  const safePaisa = Number.isFinite(paisa) ? Math.round(paisa) : 0;
  const rupees = safePaisa / 100;
  const hasDecimals = safePaisa % 100 !== 0;
  return `Rs. ${rupees.toLocaleString('en-PK', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Calculates exact integer-paisa price for weight-based or unit-based selection.
 * Base price is per 1 baseUnit (e.g., 1 KG = 1000g, 1 Litre = 1000ml, 1 Dozen = 12 PCS).
 */
export function calculateWeightPricePaisa(
  basePricePerUnitPaisa: number,
  baseUnit: ProductUnit,
  selectedAmount: number,
  mode: 'grams_or_ml' | 'units'
): number {
  if (basePricePerUnitPaisa <= 0 || selectedAmount <= 0) return 0;
  if (mode === 'units') {
    return Math.round(basePricePerUnitPaisa * selectedAmount);
  }
  const divisor =
    baseUnit === 'KG' || baseUnit === 'Litre'
      ? 1000
      : baseUnit === 'Dozen'
        ? 12
        : 1;
  return Math.round((basePricePerUnitPaisa * selectedAmount) / divisor);
}

export interface CartSummary {
  subtotalPaisa: number;
  discountPaisa: number;
  deliveryFeePaisa: number;
  deliveryFeeConfirmed: boolean;
  meetsMinimumOrder: boolean;
  minOrderPaisa: number | null;
  freeDeliveryThresholdPaisa: number | null;
  amountToFreeDeliveryPaisa: number | null;
  totalPaisa: number;
  couponError?: string;
}

export function calculateCartSummary(
  items: CartItem[],
  coupon: Coupon | null,
  zone: ServiceZone | null,
  settings: StoreSettings
): CartSummary {
  const subtotalPaisa = items.reduce(
    (sum, item) => sum + item.unitPricePaisa * item.quantity,
    0
  );

  let discountPaisa = 0;
  let couponError: string | undefined;
  if (coupon) {
    const today = new Date().toISOString().slice(0, 10);
    if (!coupon.isActive) {
      couponError = 'This coupon is currently inactive.';
    } else if (coupon.expiresAt && coupon.expiresAt < today) {
      couponError = 'This coupon has expired.';
    } else if (subtotalPaisa < coupon.minOrderPaisa) {
      couponError = `Minimum order of ${formatPkr(coupon.minOrderPaisa)} required for ${coupon.code}.`;
    } else if (coupon.discountType === 'percentage') {
      discountPaisa = Math.round((subtotalPaisa * coupon.value) / 100);
    } else {
      discountPaisa = Math.min(subtotalPaisa, coupon.value);
    }
  }

  const afterDiscount = Math.max(0, subtotalPaisa - discountPaisa);

  let deliveryFeePaisa = 0;
  let deliveryFeeConfirmed = false;
  let meetsMinimumOrder = true;
  let minOrderPaisa: number | null = null;
  let freeDeliveryThresholdPaisa: number | null = null;
  let amountToFreeDeliveryPaisa: number | null = null;

  if (
    settings.deliveryConfigured &&
    zone &&
    zone.deliveryAvailable &&
    zone.rulesConfirmed &&
    zone.chargePaisa !== null
  ) {
    deliveryFeeConfirmed = true;
    minOrderPaisa = zone.minOrderPaisa;
    freeDeliveryThresholdPaisa = zone.freeDeliveryThresholdPaisa;

    if (minOrderPaisa !== null && afterDiscount < minOrderPaisa) {
      meetsMinimumOrder = false;
    }

    if (
      freeDeliveryThresholdPaisa !== null &&
      afterDiscount >= freeDeliveryThresholdPaisa
    ) {
      deliveryFeePaisa = 0;
      amountToFreeDeliveryPaisa = 0;
    } else {
      deliveryFeePaisa = zone.chargePaisa;
      if (freeDeliveryThresholdPaisa !== null) {
        amountToFreeDeliveryPaisa = Math.max(
          0,
          freeDeliveryThresholdPaisa - afterDiscount
        );
      }
    }
  }

  return {
    subtotalPaisa,
    discountPaisa,
    deliveryFeePaisa,
    deliveryFeeConfirmed,
    meetsMinimumOrder,
    minOrderPaisa,
    freeDeliveryThresholdPaisa,
    amountToFreeDeliveryPaisa,
    totalPaisa: afterDiscount + deliveryFeePaisa,
    couponError,
  };
}

export interface FefoAllocation {
  allocated: Array<{ batchId: string; batchNumber: string; quantity: number; expiryDate?: string }>;
  shortfall: number;
  blockedExpiredQty: number;
}

/**
 * First Expired, First Out (FEFO) batch allocator.
 * Blocks expired batches by default so expired goods cannot be sold.
 */
export function selectFefoBatches(
  batches: ProductBatch[],
  requestedQty: number,
  referenceDateIso: string
): FefoAllocation {
  let blockedExpiredQty = 0;
  const sellable = batches
    .filter((b) => {
      const usable = Math.max(0, b.quantity - b.damagedQuantity);
      if (usable <= 0) return false;
      if (b.expiryDate && b.expiryDate < referenceDateIso) {
        blockedExpiredQty += usable;
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (!a.expiryDate && !b.expiryDate) return a.receivedAt.localeCompare(b.receivedAt);
      if (!a.expiryDate) return 1;
      if (!b.expiryDate) return -1;
      return a.expiryDate.localeCompare(b.expiryDate);
    });

  let remaining = requestedQty;
  const allocated: FefoAllocation['allocated'] = [];

  for (const batch of sellable) {
    if (remaining <= 0) break;
    const usable = Math.max(0, batch.quantity - batch.damagedQuantity);
    const take = Math.min(usable, remaining);
    if (take > 0) {
      allocated.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        quantity: take,
        expiryDate: batch.expiryDate,
      });
      remaining -= take;
    }
  }

  return {
    allocated,
    shortfall: Math.max(0, remaining),
    blockedExpiredQty,
  };
}

export interface PickingAdjustmentInput {
  itemId: string;
  picked: boolean;
  pickedQuantity?: number;
  actualWeightGrams?: number;
  unavailable?: boolean;
  substituteProductName?: string;
  substituteUnitPricePaisa?: number;
}

export interface WeighingRecalculationResult {
  items: OrderItem[];
  subtotalPaisa: number;
  finalTotalPaisa: number;
  priceChangeRecord: PriceChangeRecord | null;
  requiresPrepaidAuthorization: boolean;
}

export function recalculateOrderAfterWeighing(
  order: Order,
  updates: PickingAdjustmentInput[],
  timestampIso: string
): WeighingRecalculationResult {
  const updateMap = new Map(updates.map((u) => [u.itemId, u]));
  const updatedItems: OrderItem[] = order.items.map((item) => {
    const upd = updateMap.get(item.id);
    if (!upd) return item;

    if (upd.unavailable) {
      if (upd.substituteProductName && upd.substituteUnitPricePaisa !== undefined) {
        const qty = upd.pickedQuantity ?? item.orderedQuantity;
        return {
          ...item,
          picked: true,
          unavailable: true,
          substituteProductName: upd.substituteProductName,
          substituteUnitPricePaisa: upd.substituteUnitPricePaisa,
          pickedQuantity: qty,
          finalLineTotalPaisa: Math.round(upd.substituteUnitPricePaisa * qty),
        };
      }
      return {
        ...item,
        picked: false,
        unavailable: true,
        pickedQuantity: 0,
        finalLineTotalPaisa: 0,
      };
    }

    const pickedQty = upd.pickedQuantity ?? item.orderedQuantity;
    let finalLineTotalPaisa = Math.round(item.unitPricePaisa * pickedQty);

    if (
      upd.actualWeightGrams &&
      item.estimatedWeightGrams &&
      item.estimatedWeightGrams > 0
    ) {
      const ratio = upd.actualWeightGrams / item.estimatedWeightGrams;
      finalLineTotalPaisa = Math.round(item.estimatedLineTotalPaisa * ratio);
    }

    return {
      ...item,
      picked: upd.picked,
      unavailable: false,
      pickedQuantity: pickedQty,
      actualWeightGrams: upd.actualWeightGrams ?? item.actualWeightGrams,
      finalLineTotalPaisa,
    };
  });

  const newSubtotal = updatedItems.reduce((sum, i) => sum + i.finalLineTotalPaisa, 0);
  const newFinalTotal = Math.max(
    0,
    newSubtotal - order.discountPaisa + order.deliveryFeePaisa
  );

  const changed = newFinalTotal !== order.finalTotalPaisa;
  const isPrepaid =
    order.paymentMethod !== 'cod' && order.paymentStatus === 'paid';
  const increased = newFinalTotal > order.finalTotalPaisa;

  const priceChangeRecord: PriceChangeRecord | null = changed
    ? {
        timestamp: timestampIso,
        reason: updatedItems.some((i) => i.unavailable)
          ? 'Item unavailability / substitution adjustment'
          : 'Actual picked weight adjustment',
        previousTotalPaisa: order.finalTotalPaisa,
        newTotalPaisa: newFinalTotal,
        requiresCustomerApproval:
          updatedItems.some((i) => i.unavailable && Boolean(i.substituteProductName)) ||
          (isPrepaid && increased),
      }
    : null;

  return {
    items: updatedItems,
    subtotalPaisa: newSubtotal,
    finalTotalPaisa: newFinalTotal,
    priceChangeRecord,
    requiresPrepaidAuthorization: isPrepaid && increased,
  };
}

export function formatOrderNumber(sequence: number, year = 2026): string {
  const padded = String(Math.max(1, Math.floor(sequence))).padStart(6, '0');
  return `SMM-${year}-${padded}`;
}

export function buildWhatsAppUrl(
  context: 'general' | 'product' | 'order' | 'delivery' | 'payment',
  detail = ''
): string {
  const base = SM_MART_INFO.whatsappUrl;
  let message = 'Assalam-o-Alaikum SM MART, I need assistance.';
  switch (context) {
    case 'product':
      message = `Assalam-o-Alaikum SM MART, I have an inquiry about product: ${detail}`;
      break;
    case 'order':
      message = `Assalam-o-Alaikum SM MART, I need order assistance for ${detail || 'my order'}.`;
      break;
    case 'delivery':
      message = `Assalam-o-Alaikum SM MART, I want to check Haroonabad delivery availability for ${detail || 'my area'}.`;
      break;
    case 'payment':
      message = `Assalam-o-Alaikum SM MART, please share bank transfer payment details for ${detail || 'my order'}.`;
      break;
    default:
      message = detail
        ? `Assalam-o-Alaikum SM MART, ${detail}`
        : 'Assalam-o-Alaikum SM MART, I would like customer support.';
  }
  return `${base}?text=${encodeURIComponent(message)}`;
}

export interface AnalyticsSummary {
  totalSalesPaisa: number;
  todaysSalesPaisa: number;
  grossProfitPaisa: number;
  totalOrders: number;
  pendingOrders: number;
  processingOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  lowStockProducts: Product[];
  outOfStockProducts: Product[];
  expiringSoonBatches: ProductBatch[];
  expiredBatches: ProductBatch[];
  inventoryCostValuationPaisa: number;
  inventoryRetailValuationPaisa: number;
  codCollectedPaisa: number;
  codPendingPaisa: number;
}

export function calculateAnalyticsSummary(
  orders: Order[],
  products: Product[],
  batches: ProductBatch[],
  referenceDateIso: string
): AnalyticsSummary {
  const validOrders = orders.filter(
    (o) => o.status !== 'cancelled' && o.status !== 'refunded'
  );
  const totalSalesPaisa = validOrders.reduce((sum, o) => sum + o.finalTotalPaisa, 0);
  const todaysSalesPaisa = validOrders
    .filter((o) => o.createdAt.slice(0, 10) === referenceDateIso)
    .reduce((sum, o) => sum + o.finalTotalPaisa, 0);

  const productMap = new Map(products.map((p) => [p.id, p]));
  let totalCostPaisa = 0;
  for (const order of validOrders) {
    for (const item of order.items) {
      const p = productMap.get(item.productId);
      if (p) {
        const qty = item.pickedQuantity ?? item.orderedQuantity;
        totalCostPaisa += Math.round(p.purchaseCostPaisa * qty);
      }
    }
  }
  const grossProfitPaisa = Math.max(0, totalSalesPaisa - totalCostPaisa);

  const pendingOrders = orders.filter((o) => o.status === 'new_order').length;
  const processingOrders = orders.filter((o) =>
    [
      'confirmed',
      'picking',
      'weighing',
      'substitution_review',
      'packed',
      'ready_for_delivery',
      'out_for_delivery',
    ].includes(o.status)
  ).length;
  const deliveredOrders = orders.filter((o) => o.status === 'delivered').length;
  const cancelledOrders = orders.filter(
    (o) => o.status === 'cancelled' || o.status === 'refunded'
  ).length;

  const lowStockProducts = products.filter(
    (p) => p.availableStock > 0 && p.availableStock <= p.lowStockThreshold
  );
  const outOfStockProducts = products.filter((p) => p.availableStock <= 0);

  const refTime = new Date(referenceDateIso).getTime();
  const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
  const expiredBatches = batches.filter(
    (b) => b.quantity > 0 && b.expiryDate && b.expiryDate < referenceDateIso
  );
  const expiringSoonBatches = batches.filter((b) => {
    if (b.quantity <= 0 || !b.expiryDate || b.expiryDate < referenceDateIso) return false;
    const expTime = new Date(b.expiryDate).getTime();
    return expTime - refTime <= fourteenDaysMs;
  });

  const inventoryCostValuationPaisa = products.reduce(
    (sum, p) => sum + Math.round(p.purchaseCostPaisa * p.availableStock),
    0
  );
  const inventoryRetailValuationPaisa = products.reduce(
    (sum, p) =>
      sum +
      Math.round((p.discountPricePaisa ?? p.sellingPricePaisa) * p.availableStock),
    0
  );

  const codCollectedPaisa = orders
    .filter((o) => o.paymentMethod === 'cod' && o.paymentStatus === 'cod_collected')
    .reduce((sum, o) => sum + (o.codCollectedPaisa ?? o.finalTotalPaisa), 0);

  const codPendingPaisa = validOrders
    .filter((o) => o.paymentMethod === 'cod' && o.paymentStatus !== 'cod_collected')
    .reduce((sum, o) => sum + o.finalTotalPaisa, 0);

  return {
    totalSalesPaisa,
    todaysSalesPaisa,
    grossProfitPaisa,
    totalOrders: orders.length,
    pendingOrders,
    processingOrders,
    deliveredOrders,
    cancelledOrders,
    lowStockProducts,
    outOfStockProducts,
    expiringSoonBatches,
    expiredBatches,
    inventoryCostValuationPaisa,
    inventoryRetailValuationPaisa,
    codCollectedPaisa,
    codPendingPaisa,
  };
}
