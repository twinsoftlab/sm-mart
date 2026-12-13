export const SM_MART_INFO = {
  name: 'SM MART',
  tagline: 'Your Daily Needs, Delivered Fresh.',
  address: 'Quaid-e-Azam Road, Haroonabad, Pakistan.',
  city: 'Haroonabad',
  country: 'Pakistan',
  whatsappDisplay: '0334-8472472',
  whatsappNotice: 'WhatsApp Only (Not for voice calls)',
  whatsappUrl: 'https://wa.me/923348472472',
  facebookUrl: 'https://www.facebook.com/share/p/1A2sgXo7Nj/',
  bankTransferNotice:
    'Please contact SM MART on WhatsApp to confirm bank transfer details.',
  footerPaymentNotice: 'Please contact SM MART on WhatsApp to confirm bank transfer details.',
} as const;

export type ProductUnit =
  | 'KG'
  | 'Gram'
  | 'PCS'
  | 'Dozen'
  | 'Litre'
  | 'ML'
  | 'Packet'
  | 'Box'
  | 'Bottle'
  | 'Carton';

export type ProductType =
  | 'simple'
  | 'variable'
  | 'weight_based'
  | 'packaged'
  | 'perishable';

export interface Subcategory {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string;
  iconKey: string;
  displayOrder: number;
  isActive: boolean;
  subcategories: Subcategory[];
  updatedAt: string;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface ProductVariant {
  id: string;
  label: string;
  unit: ProductUnit;
  quantityValue: number; // e.g., 500 for 500g/500ml, 1 for 1kg/1L, 6 for half dozen
  weightGramsOrMl?: number;
  pricePaisa: number;
  discountPricePaisa?: number;
  skuSuffix: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  sku: string;
  barcode: string;
  images: string[];
  videos?: string[];
  description: string;
  categoryId: string;
  subcategoryId?: string;
  brandId?: string;
  purchaseCostPaisa: number; // Kept isolated from public API responses
  sellingPricePaisa: number;
  discountPricePaisa?: number;
  unit: ProductUnit;
  productType: ProductType;
  variants: ProductVariant[];
  allowCustomWeight: boolean;
  minWeightGrams?: number;
  maxWeightGrams?: number;
  weightStepGrams?: number;
  availableStock: number;
  lowStockThreshold: number;
  batchNumber?: string;
  expiryDate?: string; // YYYY-MM-DD
  tags: string[];
  seoTitle: string;
  seoDescription: string;
  isActive: boolean;
  isFeatured: boolean;
  isBestSeller: boolean;
  isDailyDeal: boolean;
  isNewArrival: boolean;
  isSpecialOffer: boolean;
  updatedAt: string;
}

export interface ProductBatch {
  id: string;
  productId: string;
  batchNumber: string;
  expiryDate?: string; // YYYY-MM-DD
  quantity: number;
  damagedQuantity: number;
  unitCostPaisa: number;
  receivedAt: string;
}

export type InventoryMovementType =
  | 'receive'
  | 'reserve'
  | 'deduct'
  | 'restore'
  | 'adjust'
  | 'damaged';

export interface InventoryMovement {
  id: string;
  productId: string;
  productName: string;
  type: InventoryMovementType;
  quantityDelta: number;
  reference: string;
  actorName: string;
  note?: string;
  createdAt: string;
}

export interface ServiceZone {
  id: string;
  city: string;
  areaName: string;
  deliveryAvailable: boolean;
  rulesConfirmed: boolean;
  chargePaisa: number | null;
  minOrderPaisa: number | null;
  freeDeliveryThresholdPaisa: number | null;
  cutoffTime: string;
  updatedAt: string;
}

export interface DeliverySlot {
  id: string;
  label: string;
  cutoffTime: string;
  capacity: number;
  isActive: boolean;
}

export type DayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface DayHours {
  day: DayKey;
  label: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
}

export interface StoreHoliday {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
}

export interface StoreSettings {
  id: string;
  storeName: string;
  hoursConfigured: boolean;
  deliveryConfigured: boolean;
  temporarilyClosed: boolean;
  closureReason: string;
  weeklySchedule: DayHours[];
  holidays: StoreHoliday[];
  updatedAt: string;
}

export interface CartItem {
  id: string; // unique cart line key: productId + variantId/customWeight
  productId: string;
  productName: string;
  productSlug: string;
  sku: string;
  imageUrl?: string;
  categoryId: string;
  unit: ProductUnit;
  productType: ProductType;
  variantId?: string;
  variantLabel: string;
  unitPricePaisa: number;
  quantity: number;
  estimatedWeightGrams?: number;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  value: number; // percentage (1-100) or fixed paisa
  minOrderPaisa: number;
  expiresAt?: string;
  isActive: boolean;
}

export type OrderStatus =
  | 'new_order'
  | 'confirmed'
  | 'picking'
  | 'weighing'
  | 'substitution_review'
  | 'packed'
  | 'ready_for_delivery'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export type PaymentMethod =
  | 'cod'
  | 'bank_transfer'
  | 'jazzcash'
  | 'easypaisa'
  | 'safepay';

export type PaymentStatus =
  | 'pending'
  | 'awaiting_whatsapp_confirmation'
  | 'paid'
  | 'cod_collected'
  | 'failed'
  | 'refunded';

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  unit: ProductUnit;
  productType: ProductType;
  variantLabel: string;
  unitPricePaisa: number;
  orderedQuantity: number;
  pickedQuantity?: number;
  estimatedWeightGrams?: number;
  actualWeightGrams?: number;
  estimatedLineTotalPaisa: number;
  finalLineTotalPaisa: number;
  picked: boolean;
  unavailable?: boolean;
  substituteProductName?: string;
  substituteUnitPricePaisa?: number;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  note: string;
  actor: string;
  timestamp: string;
}

export interface PriceChangeRecord {
  timestamp: string;
  reason: string;
  previousTotalPaisa: number;
  newTotalPaisa: number;
  requiresCustomerApproval: boolean;
  approvedByCustomer?: boolean;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  isGuest: boolean;
  customerName: string;
  whatsapp: string;
  email: string;
  city: string;
  areaId: string;
  areaName: string;
  fullAddress: string;
  deliveryInstructions: string;
  deliveryDate: string;
  deliverySlotId: string;
  deliverySlotLabel: string;
  items: OrderItem[];
  subtotalPaisa: number;
  discountPaisa: number;
  deliveryFeePaisa: number;
  deliveryFeeConfirmed: boolean;
  estimatedTotalPaisa: number;
  finalTotalPaisa: number;
  couponCode?: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  riderId?: string;
  riderName?: string;
  codCollectedPaisa?: number;
  deliveryNote?: string;
  failedDeliveryReason?: string;
  cancellationRequested?: boolean;
  returnRequested?: boolean;
  returnReason?: string;
  substitutionApproved?: boolean;
  statusHistory: OrderStatusEvent[];
  priceChangeHistory: PriceChangeRecord[];
  loyaltyPointsEarned?: number;
  loyaltyPointsReversed?: boolean;
  orderSource?: 'storefront' | 'whatsapp';
  createdAt: string;
  updatedAt: string;
}

export interface Rider {
  id: string;
  name: string;
  whatsapp: string;
  vehicle: string;
  isAvailable: boolean;
}

export interface Review {
  id: string;
  userId: string;
  authorName: string;
  productId?: string;
  rating: number;
  comment: string;
  isApproved: boolean;
  createdAt: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaTarget: string;
  imageUrl?: string;
  isActive: boolean;
}

export interface PromoAnnouncement {
  id: string;
  enabled: boolean;
  badgeText: string;
  title: string;
  description: string;
  highlights: string[];
  ctaLabel: string;
  ctaTarget: string;
  imageUrl?: string;
  updatedAt: string;
}

export interface CustomerAddress {
  id: string;
  label: string;
  recipientName: string;
  whatsapp: string;
  city: string;
  areaId: string;
  areaName?: string;
  fullAddress: string;
  landmark?: string;
  isDefault: boolean;
}

export interface CustomerNotification {
  id: string;
  type?: string;
  title: string;
  message: string;
  orderNumber?: string;
  isRead: boolean;
  createdAt: string;
}

export type LoyaltyTier = 'Silver' | 'Gold' | 'Platinum';

export type LoyaltyTransactionType =
  | 'earn_welcome'
  | 'earn_order'
  | 'earn_bonus'
  | 'redeem_voucher'
  | 'adjust';

export interface LoyaltyTransaction {
  id: string;
  type: LoyaltyTransactionType;
  pointsDelta: number;
  balanceAfter: number;
  description: string;
  reference?: string;
  createdAt: string;
}

export interface LoyaltyVoucher {
  id: string;
  code: string;
  title: string;
  pointsSpent: number;
  discountPaisa: number;
  minOrderPaisa: number;
  status: 'active' | 'used';
  createdAt: string;
  usedOrderNumber?: string;
}

export interface LoyaltyAccount {
  userId: string;
  pointsBalance: number;
  lifetimeEarned: number;
  lifetimeRedeemed: number;
  lastCheckInDate?: string; // YYYY-MM-DD
  profileBonusClaimed: boolean;
  preferredAreaId?: string;
  transactions: LoyaltyTransaction[];
  vouchers: LoyaltyVoucher[];
  updatedAt: string;
}

export type StaffRole =
  | 'super_admin'
  | 'store_manager'
  | 'inventory_clerk'
  | 'picker_packer'
  | 'rider';

export type RbacModuleId =
  | 'dashboard'
  | 'orders'
  | 'products'
  | 'categories'
  | 'customers'
  | 'riders'
  | 'banners'
  | 'settings'
  | 'reports'
  | 'roles'
  | 'staff';

export type RbacAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'update_order_status';

export type RolePermissionSet = Record<RbacModuleId, Record<RbacAction, boolean>>;
export type RolePermissionsMap = Record<StaffRole, RolePermissionSet>;

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: StaffRole;
  isActive: boolean;
  hasCustomPasscode?: boolean;
}

export interface GatewayAvailability {
  cod: { enabled: true; label: string };
  bank_transfer: { enabled: true; label: string; notice: string };
  jazzcash: { enabled: boolean; label: string; reason?: string };
  easypaisa: { enabled: boolean; label: string; reason?: string };
  safepay: { enabled: boolean; label: string; reason?: string };
}

export interface PriceDropAlert {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  email: string;
  subscribedPricePaisa: number;
  status: 'active' | 'notified';
  createdAt: string;
  notifiedAt?: string;
  notifiedPricePaisa?: number;
}
