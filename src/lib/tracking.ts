import {
  Order,
  OrderStatus,
  OrderStatusEvent,
  PaymentMethod,
  PaymentStatus,
  PriceChangeRecord,
  ProductUnit,
} from './types.js';

export interface PublicOrderItemSummary {
  id: string;
  productName: string;
  variantLabel: string;
  unit: ProductUnit;
  orderedQuantity: number;
  pickedQuantity?: number;
  picked: boolean;
  unavailable?: boolean;
}

export interface PublicOrderTracking {
  orderNumber: string;
  status: OrderStatus;
  city: string;
  areaName: string;
  deliveryDate: string;
  deliverySlotLabel: string;
  itemCount: number;
  itemsSummary: PublicOrderItemSummary[];
  finalTotalPaisa: number;
  deliveryFeeConfirmed: boolean;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  riderName?: string;
  cancellationRequested?: boolean;
  substitutionApproved?: boolean;
  priceChangeHistory: PriceChangeRecord[];
  statusHistory: OrderStatusEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface TrackingStageInfo {
  stepIndex: number; // 0..4
  label: string;
  description: string;
  tone: 'info' | 'warning' | 'success' | 'danger';
  isException: boolean;
}

export const DELIVERY_TRACKING_STAGES = [
  { key: 'placed', label: 'Order Placed' },
  { key: 'preparing', label: 'Confirmed & Picking' },
  { key: 'packed', label: 'Packed & Ready' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
] as const;

export function normalizeOrderNumberInput(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, '').toUpperCase();
}

export function isValidOrderNumberFormat(normalized: string): boolean {
  return /^SMM-\d{4}-\d{4,8}$/.test(normalized);
}

export function getOrderTrackingStage(status: OrderStatus): TrackingStageInfo {
  switch (status) {
    case 'new_order':
      return {
        stepIndex: 0,
        label: 'Order Placed',
        description: 'Received by SM MART Haroonabad and queued for store confirmation.',
        tone: 'info',
        isException: false,
      };
    case 'confirmed':
      return {
        stepIndex: 1,
        label: 'Confirmed',
        description: 'Store team confirmed your order and assigned a picker.',
        tone: 'info',
        isException: false,
      };
    case 'picking':
      return {
        stepIndex: 1,
        label: 'Picking Groceries',
        description: 'Fresh items and pantry staples are being picked from shelves.',
        tone: 'info',
        isException: false,
      };
    case 'weighing':
      return {
        stepIndex: 1,
        label: 'Scale Weighing',
        description: 'Weight-based loose rashan items are being weighed.',
        tone: 'info',
        isException: false,
      };
    case 'substitution_review':
      return {
        stepIndex: 1,
        label: 'Awaiting Approval',
        description: 'Weight or substitution update needs your review before dispatch.',
        tone: 'warning',
        isException: true,
      };
    case 'packed':
      return {
        stepIndex: 2,
        label: 'Packed & Sealed',
        description: 'Order is packed and checked for your Haroonabad delivery slot.',
        tone: 'info',
        isException: false,
      };
    case 'ready_for_delivery':
      return {
        stepIndex: 2,
        label: 'Ready for Dispatch',
        description: 'Waiting for Haroonabad rider handover at the dispatch desk.',
        tone: 'info',
        isException: false,
      };
    case 'out_for_delivery':
      return {
        stepIndex: 3,
        label: 'Out for Delivery',
        description: 'Your SM MART rider is on the way to your Haroonabad area.',
        tone: 'info',
        isException: false,
      };
    case 'delivered':
      return {
        stepIndex: 4,
        label: 'Delivered',
        description: 'Order delivered successfully. Thank you for shopping with SM MART.',
        tone: 'success',
        isException: false,
      };
    case 'cancelled':
      return {
        stepIndex: 0,
        label: 'Cancelled',
        description: 'This order was cancelled. Contact SM MART on WhatsApp for assistance.',
        tone: 'danger',
        isException: true,
      };
    case 'refunded':
      return {
        stepIndex: 4,
        label: 'Refunded',
        description: 'Order refund has been processed by SM MART.',
        tone: 'warning',
        isException: true,
      };
  }
}

/**
 * Strips private customer details (full address, WhatsApp number, email, account ID,
 * and full customer name) so unauthenticated homepage order tracking stays safe.
 */
export function toPublicOrderTracking(order: Order): PublicOrderTracking {
  const customerNameLower = order.customerName.trim().toLowerCase();
  const safeRiderFirstName = order.riderName
    ? order.riderName.trim().split(/\s+/)[0]
    : undefined;

  return {
    orderNumber: order.orderNumber,
    status: order.status,
    city: order.city,
    areaName: order.areaName,
    deliveryDate: order.deliveryDate,
    deliverySlotLabel: order.deliverySlotLabel,
    itemCount: order.items.length,
    itemsSummary: order.items.map((item) => ({
      id: item.id,
      productName: item.productName,
      variantLabel: item.variantLabel,
      unit: item.unit,
      orderedQuantity: item.orderedQuantity,
      pickedQuantity: item.pickedQuantity,
      picked: item.picked,
      unavailable: item.unavailable,
    })),
    finalTotalPaisa: order.finalTotalPaisa,
    deliveryFeeConfirmed: order.deliveryFeeConfirmed,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    riderName:
      order.status === 'out_for_delivery' || order.status === 'delivered'
        ? safeRiderFirstName
        : undefined,
    cancellationRequested: order.cancellationRequested,
    substitutionApproved: order.substitutionApproved,
    priceChangeHistory: order.priceChangeHistory,
    statusHistory: order.statusHistory.map((ev) => ({
      ...ev,
      actor:
        customerNameLower && ev.actor.trim().toLowerCase() === customerNameLower
          ? 'Customer'
          : ev.actor,
    })),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}
