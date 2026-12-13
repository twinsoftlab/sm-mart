import { Order, OrderStatus } from './types.js';

export type OrderFilterTab =
  | 'all'
  | 'pending'
  | 'confirmed'
  | 'packing'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export const ORDER_FILTER_TABS: { id: OrderFilterTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'packing', label: 'Packing' },
  { id: 'out_for_delivery', label: 'Out for Delivery' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
];

export const PACKING_STATUSES: OrderStatus[] = [
  'picking',
  'weighing',
  'substitution_review',
  'packed',
  'ready_for_delivery',
];

export function matchesOrderFilterTab(order: Pick<Order, 'status'>, tab: OrderFilterTab): boolean {
  switch (tab) {
    case 'all':
      return true;
    case 'pending':
      return order.status === 'new_order';
    case 'confirmed':
      return order.status === 'confirmed';
    case 'packing':
      return PACKING_STATUSES.includes(order.status);
    case 'out_for_delivery':
      return order.status === 'out_for_delivery';
    case 'delivered':
      return order.status === 'delivered';
    case 'cancelled':
      return order.status === 'cancelled' || order.status === 'refunded';
  }
}

export function matchesOrderSearch(
  order: Pick<Order, 'orderNumber' | 'customerName' | 'whatsapp' | 'areaName' | 'fullAddress'>,
  rawQuery: string
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const digitsQ = q.replace(/\D/g, '');
  const phoneDigits = (order.whatsapp || '').replace(/\D/g, '');

  return (
    order.orderNumber.toLowerCase().includes(q) ||
    order.customerName.toLowerCase().includes(q) ||
    order.whatsapp.toLowerCase().includes(q) ||
    (digitsQ.length >= 3 && phoneDigits.includes(digitsQ)) ||
    order.areaName.toLowerCase().includes(q) ||
    order.fullAddress.toLowerCase().includes(q)
  );
}

export function filterOrdersForAdmin<
  T extends Pick<Order, 'status' | 'orderNumber' | 'customerName' | 'whatsapp' | 'areaName' | 'fullAddress'>
>(orders: T[], tab: OrderFilterTab, searchQuery: string): T[] {
  return orders.filter(
    (order) => matchesOrderFilterTab(order, tab) && matchesOrderSearch(order, searchQuery)
  );
}

export function countOrdersByFilterTab(orders: Pick<Order, 'status'>[]): Record<OrderFilterTab, number> {
  const counts: Record<OrderFilterTab, number> = {
    all: orders.length,
    pending: 0,
    confirmed: 0,
    packing: 0,
    out_for_delivery: 0,
    delivered: 0,
    cancelled: 0,
  };
  for (const order of orders) {
    for (const tab of ORDER_FILTER_TABS) {
      if (tab.id !== 'all' && matchesOrderFilterTab(order, tab.id)) {
        counts[tab.id] += 1;
      }
    }
  }
  return counts;
}

export function getOrderStatusBadgeInfo(status: OrderStatus): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'new_order':
      return {
        label: 'Pending',
        toneClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      };
    case 'confirmed':
      return {
        label: 'Confirmed',
        toneClass: 'bg-cyan-100 text-[#086380] dark:bg-cyan-950/60 dark:text-[#44C4E8]',
      };
    case 'picking':
    case 'weighing':
    case 'substitution_review':
    case 'packed':
    case 'ready_for_delivery':
      return {
        label: status === 'packed' ? 'Packed' : status === 'ready_for_delivery' ? 'Ready for Dispatch' : 'Packing',
        toneClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
      };
    case 'out_for_delivery':
      return {
        label: 'Out for Delivery',
        toneClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
      };
    case 'delivered':
      return {
        label: 'Delivered',
        toneClass: 'bg-lime-100 text-[#3B7314] dark:bg-lime-950/60 dark:text-[#9FD35B]',
      };
    case 'cancelled':
    case 'refunded':
      return {
        label: status === 'refunded' ? 'Refunded' : 'Cancelled',
        toneClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
      };
  }
}

export function getNextWorkflowStage(status: OrderStatus): {
  nextStatus: OrderStatus;
  buttonLabel: string;
  requiresRider?: boolean;
} | null {
  switch (status) {
    case 'new_order':
      return { nextStatus: 'confirmed', buttonLabel: 'Confirm' };
    case 'confirmed':
      return { nextStatus: 'packed', buttonLabel: 'Pack Order' };
    case 'picking':
    case 'weighing':
    case 'substitution_review':
      return { nextStatus: 'packed', buttonLabel: 'Mark Packed' };
    case 'packed':
    case 'ready_for_delivery':
      return { nextStatus: 'out_for_delivery', buttonLabel: 'Out for Delivery', requiresRider: true };
    case 'out_for_delivery':
      return { nextStatus: 'delivered', buttonLabel: 'Mark Delivered' };
    default:
      return null;
  }
}
