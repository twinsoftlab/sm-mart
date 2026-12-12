import { getOrderStatusBadgeInfo } from './orderWorkflow';
import { Order, PaymentMethod, PaymentStatus } from './types';

export interface InvoiceLineItem {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  qtyDisplay: string;
  unitLabel: string;
  unitRatePaisa: number;
  lineAmountPaisa: number;
  unavailable: boolean;
}

export interface OrderInvoiceViewModel {
  invoiceNumber: string;
  invoiceDateFormatted: string;
  invoiceTimeFormatted: string;
  statusLabel: string;
  statusToneClass: string;
  orderSourceLabel: string;
  paymentMethodLabel: string;
  paymentStatusLabel: string;
  isPaidInFull: boolean;
  deliveryScheduleLabel: string;
  riderLabel: string;
  billTo: {
    name: string;
    whatsapp: string;
    email?: string;
  };
  shipTo: {
    areaLine: string;
    fullAddress: string;
    instructions?: string;
  };
  lineItems: InvoiceLineItem[];
  subtotalPaisa: number;
  discountPaisa: number;
  couponCode?: string;
  deliveryFeePaisa: number;
  deliveryFeeConfirmed: boolean;
  totalPaisa: number;
  paidAmountPaisa: number;
  balanceDuePaisa: number;
}

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: 'Cash on Delivery',
  bank_transfer: 'Bank Transfer',
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  safepay: 'Safepay',
};

const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: 'Pending',
  awaiting_whatsapp_confirmation: 'Awaiting WhatsApp Confirmation',
  paid: 'Paid',
  cod_collected: 'COD Collected',
  failed: 'Payment Failed',
  refunded: 'Refunded',
};

export function formatInvoiceDate(iso: string): { date: string; time: string } {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { date: iso.slice(0, 10) || 'Today', time: '' };
  }
  return {
    date: parsed.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    time: parsed.toLocaleTimeString('en-PK', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export function buildOrderInvoiceData(order: Order): OrderInvoiceViewModel {
  const { date: invoiceDateFormatted, time: invoiceTimeFormatted } = formatInvoiceDate(
    order.createdAt
  );
  const badge = getOrderStatusBadgeInfo(order.status);
  const isPaidInFull =
    order.paymentStatus === 'paid' || order.paymentStatus === 'cod_collected';
  const paidAmountPaisa = isPaidInFull
    ? order.codCollectedPaisa ?? order.finalTotalPaisa
    : 0;
  const balanceDuePaisa =
    order.status === 'cancelled' || order.status === 'refunded' || isPaidInFull
      ? 0
      : Math.max(0, order.finalTotalPaisa);

  const lineItems: InvoiceLineItem[] = order.items.map((item, idx) => {
    const qty = item.pickedQuantity ?? item.orderedQuantity;
    const isSubstituted = Boolean(item.substituteProductName);
    const isRemoved = Boolean(item.unavailable && !item.substituteProductName);
    const title = item.substituteProductName || item.productName;

    const subtitleParts = [
      item.variantLabel,
      item.sku ? `SKU: ${item.sku}` : '',
      item.actualWeightGrams
        ? `Weighed: ${item.actualWeightGrams}g`
        : item.estimatedWeightGrams
          ? `Est: ${item.estimatedWeightGrams}g`
          : '',
      isSubstituted ? `Substituted for ${item.productName}` : '',
      isRemoved ? 'Unavailable — excluded from final bill' : '',
    ].filter(Boolean);

    const unitRatePaisa =
      item.substituteUnitPricePaisa ?? item.unitPricePaisa;

    return {
      id: item.id,
      index: idx + 1,
      title,
      subtitle: subtitleParts.join(' · '),
      qtyDisplay: Number.isInteger(qty) ? qty.toFixed(0) : qty.toFixed(2),
      unitLabel: item.unit,
      unitRatePaisa,
      lineAmountPaisa: item.finalLineTotalPaisa,
      unavailable: isRemoved,
    };
  });

  const deliveryScheduleLabel = [order.deliveryDate, order.deliverySlotLabel]
    .filter(Boolean)
    .join(' · ');

  return {
    invoiceNumber: order.orderNumber,
    invoiceDateFormatted,
    invoiceTimeFormatted,
    statusLabel: badge.label,
    statusToneClass: badge.toneClass,
    orderSourceLabel:
      order.orderSource === 'whatsapp' ? 'WhatsApp Checkout' : 'Website Storefront',
    paymentMethodLabel:
      PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod.toUpperCase(),
    paymentStatusLabel:
      PAYMENT_STATUS_LABELS[order.paymentStatus] || order.paymentStatus,
    isPaidInFull,
    deliveryScheduleLabel: deliveryScheduleLabel || 'Haroonabad Standard Delivery',
    riderLabel: order.riderName || 'Pending Assignment',
    billTo: {
      name: order.customerName,
      whatsapp: order.whatsapp,
      email: order.email || undefined,
    },
    shipTo: {
      areaLine: [order.areaName, order.city || 'Haroonabad'].filter(Boolean).join(', '),
      fullAddress: order.fullAddress,
      instructions: order.deliveryInstructions || undefined,
    },
    lineItems,
    subtotalPaisa: order.subtotalPaisa,
    discountPaisa: order.discountPaisa,
    couponCode: order.couponCode,
    deliveryFeePaisa: order.deliveryFeePaisa,
    deliveryFeeConfirmed: order.deliveryFeeConfirmed,
    totalPaisa: order.finalTotalPaisa,
    paidAmountPaisa,
    balanceDuePaisa,
  };
}

export function printOrderInvoice(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const cleanup = () => {
    document.body.classList.remove('printing-invoice');
    window.removeEventListener('afterprint', cleanup);
  };
  document.body.classList.add('printing-invoice');
  window.addEventListener('afterprint', cleanup);
  window.print();
  window.setTimeout(cleanup, 1500);
}
