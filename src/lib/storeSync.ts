import { create } from 'zustand';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase';
import {
  Banner,
  Brand,
  CartItem,
  Category,
  Coupon,
  CustomerAddress,
  CustomerNotification,
  DeliverySlot,
  GatewayAvailability,
  InventoryMovement,
  LoyaltyAccount,
  LoyaltyVoucher,
  Order,
  PriceDropAlert,
  Product,
  ProductBatch,
  PromoAnnouncement,
  Review,
  Rider,
  RolePermissionsMap,
  ServiceZone,
  StaffMember,
  StaffRole,
  StoreSettings,
} from './types';
import { cloneRolePermissions, DEFAULT_ROLE_PERMISSIONS } from './rbac';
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
} from './seedData';

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v !== undefined) {
          out[k] = stripUndefinedDeep(v);
        }
      }
      return out as T;
    }
  }
  return value;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  whatsapp?: string;
  role: 'customer' | StaffRole;
  isFirebaseUser: boolean;
}

interface SmMartState {
  loading: boolean;
  error: string | null;
  categories: Category[];
  brands: Brand[];
  products: Product[];
  batches: ProductBatch[];
  movements: InventoryMovement[];
  zones: ServiceZone[];
  slots: DeliverySlot[];
  settings: StoreSettings;
  coupons: Coupon[];
  riders: Rider[];
  reviews: Review[];
  banners: Banner[];
  promoAnnouncement: PromoAnnouncement;
  promoModalDismissed: boolean;
  priceDropAlerts: PriceDropAlert[];
  subscribedPriceAlerts: Record<
    string,
    { email: string; subscribedPricePaisa: number; unsubscribeToken?: string }
  >;
  orderActionTokens: Record<string, string>;
  staff: StaffMember[];
  rolePermissions: RolePermissionsMap;
  orders: Order[];
  gatewayAvailability: GatewayAvailability;

  // Shopper state
  cart: CartItem[];
  appliedCoupon: Coupon | null;
  selectedAreaId: string;
  wishlistIds: string[];
  addresses: CustomerAddress[];
  notifications: CustomerNotification[];
  darkMode: boolean;

  // Auth state (HTTP-only cookie primary + in-memory token for API calls)
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  sessionUser: SessionUser | null;
  authToken: string | null;

  // Loyalty state
  loyaltyAccount: LoyaltyAccount | null;
  loyaltyLoading: boolean;

  // Actions
  initialize: () => Promise<void>;
  toggleDarkMode: () => void;
  setSelectedAreaId: (id: string) => void;
  addToCart: (item: CartItem) => void;
  updateCartQty: (lineId: string, qty: number) => void;
  removeFromCart: (lineId: string) => void;
  clearCart: () => void;
  setAppliedCoupon: (coupon: Coupon | null) => void;
  toggleWishlist: (productId: string) => Promise<void>;
  saveAddress: (address: CustomerAddress) => Promise<void>;
  deleteAddress: (addressId: string) => Promise<void>;
  markNotificationRead: (notifId: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  setSessionAuth: (token: string, user: SessionUser, loyalty?: LoyaltyAccount | null) => void;
  setLoyaltyAccount: (loyalty: LoyaltyAccount | null) => void;
  setOrderActionToken: (orderNumber: string, token: string) => void;
  fetchLoyalty: () => Promise<void>;
  fetchMyOrders: () => Promise<void>;
  fetchAccountSync: () => Promise<void>;
  claimLoyaltyAction: (
    action: 'daily_checkin' | 'profile_bonus',
    extra?: { whatsapp?: string; preferredAreaId?: string }
  ) => Promise<{ ok: boolean; error?: string; message?: string }>;
  redeemLoyaltyPoints: (
    points: number,
    rewardTitle?: string
  ) => Promise<{ ok: boolean; error?: string; voucher?: LoyaltyVoucher; coupon?: Coupon }>;
  updateCustomerProfile: (payload: {
    name: string;
    whatsapp: string;
    preferredAreaId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  refreshAdminData: () => Promise<void>;
  dismissPromoModal: () => void;
  setPromoAnnouncement: (promoAnnouncement: PromoAnnouncement) => void;
  subscribePriceAlert: (
    productId: string,
    email: string
  ) => Promise<{
    ok: boolean;
    alreadySubscribed?: boolean;
    subscribedPricePaisa?: number;
    error?: string;
  }>;
  unsubscribePriceAlert: (
    productId: string,
    email: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateOrdersState: (order: Order) => void;
  setRolePermissions: (rolePermissions: RolePermissionsMap) => void;
  setBootstrapData: (data: Partial<SmMartState>) => void;
}

const DEFAULT_GATEWAYS: GatewayAvailability = {
  cod: { enabled: true, label: 'Cash on Delivery (COD)' },
  bank_transfer: {
    enabled: true,
    label: 'Bank Transfer',
    notice: 'Please contact SM MART on WhatsApp to confirm bank transfer details.',
  },
  jazzcash: {
    enabled: false,
    label: 'JazzCash',
    reason: 'Disabled for initial launch (architecture ready for future activation)',
  },
  easypaisa: {
    enabled: false,
    label: 'Easypaisa',
    reason: 'Disabled for initial launch (optional future gateway)',
  },
  safepay: {
    enabled: false,
    label: 'Safepay',
    reason: 'Disabled for initial launch (optional future gateway)',
  },
};

let authUnsubscribe: (() => void) | null = null;
let initializePromise: Promise<void> | null = null;

function authHeaders(authToken: string | null): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) h.Authorization = `Bearer ${authToken}`;
  return h;
}

async function persistCartToServer(
  items: CartItem[],
  couponCode: string | null,
  authToken: string | null
) {
  try {
    await fetch('/api/cart', {
      method: 'PUT',
      credentials: 'include',
      headers: authHeaders(authToken),
      body: JSON.stringify({
        items: items.map((c) => ({
          id: c.id,
          productId: c.productId,
          variantId: c.variantId,
          variantLabel: c.variantLabel,
          unitPricePaisa: c.unitPricePaisa,
          quantity: c.quantity,
          estimatedWeightGrams: c.estimatedWeightGrams,
        })),
        couponCode,
      }),
    });
  } catch {
    // Non-fatal if offline
  }
}

export const useSmMartStore = create<SmMartState>((set, get) => ({
  loading: true,
  error: null,
  categories: INITIAL_CATEGORIES,
  brands: INITIAL_BRANDS,
  products: INITIAL_PRODUCTS,
  batches: INITIAL_BATCHES,
  movements: [],
  zones: INITIAL_SERVICE_ZONES,
  slots: INITIAL_DELIVERY_SLOTS,
  settings: INITIAL_STORE_SETTINGS,
  coupons: INITIAL_COUPONS,
  riders: INITIAL_RIDERS,
  reviews: INITIAL_REVIEWS,
  banners: INITIAL_BANNERS,
  promoAnnouncement: INITIAL_PROMO_ANNOUNCEMENT,
  promoModalDismissed: false,
  priceDropAlerts: [],
  subscribedPriceAlerts: {},
  orderActionTokens: {},
  staff: INITIAL_STAFF,
  rolePermissions: cloneRolePermissions(DEFAULT_ROLE_PERMISSIONS),
  orders: [],
  gatewayAvailability: DEFAULT_GATEWAYS,

  cart: [],
  appliedCoupon: null,
  selectedAreaId: INITIAL_SERVICE_ZONES[0].id,
  wishlistIds: [],
  addresses: [],
  notifications: [],
  darkMode: false,

  authReady: false,
  firebaseUser: null,
  sessionUser: null,
  authToken: null,
  loyaltyAccount: null,
  loyaltyLoading: false,

  initialize: async () => {
    if (initializePromise) return initializePromise;
    initializePromise = (async () => {
      // Optional Google Sign-In listener (Firebase Auth only, no cloud DB)
      if (!authUnsubscribe) {
        try {
          authUnsubscribe = onAuthStateChanged(auth, async (fbUser) => {
            if (!fbUser) {
              set((s) => ({
                firebaseUser: null,
                authReady: true,
                sessionUser: s.sessionUser?.isFirebaseUser ? null : s.sessionUser,
                authToken: s.sessionUser?.isFirebaseUser ? null : s.authToken,
                loyaltyAccount: s.sessionUser?.isFirebaseUser ? null : s.loyaltyAccount,
              }));
              return;
            }
            const isAdminEmail =
              fbUser.email?.toLowerCase() === 'ranamuhammadhamid8@gmail.com' &&
              fbUser.emailVerified;
            const userObj: SessionUser = {
              id: fbUser.uid,
              name: fbUser.displayName || fbUser.email || 'SM MART Customer',
              email: fbUser.email || '',
              role: isAdminEmail ? 'super_admin' : 'customer',
              isFirebaseUser: true,
            };
            set({ firebaseUser: fbUser, sessionUser: userObj, authReady: true });

            try {
              const idToken = await fbUser.getIdToken();
              const exRes = await fetch('/api/auth/firebase-session', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ idToken }),
              });
              if (exRes.ok) {
                const exData = await exRes.json();
                set({
                  authToken: exData.token,
                  sessionUser: exData.user || userObj,
                  loyaltyAccount: exData.loyalty || null,
                });
                void get().fetchAccountSync();
                void get().fetchMyOrders();
              }
            } catch {
              // Non-fatal fallback if token exchange fails offline
            }
          });
        } catch {
          set({ authReady: true });
        }
      }

      // 1. Load live storefront catalog & settings from Neon PostgreSQL
      try {
        const res = await fetch('/api/bootstrap', { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          set({
            categories: data.categories,
            brands: data.brands,
            products: data.products,
            zones: data.zones,
            slots: data.slots,
            settings: data.settings,
            banners: data.banners,
            promoAnnouncement: data.promoAnnouncement || INITIAL_PROMO_ANNOUNCEMENT,
            reviews: data.reviews,
            gatewayAvailability: data.gatewayAvailability,
            loading: false,
          });
        } else {
          set({ loading: false });
        }
      } catch (err) {
        set({
          error: err instanceof Error ? err.message : 'Failed to load store data',
          loading: false,
        });
      }

      // 2. Restore HTTP-only cookie session & persistent cart from Neon PostgreSQL
      try {
        const [meRes, cartRes] = await Promise.all([
          fetch('/api/auth/me', { credentials: 'include' }),
          fetch('/api/cart', { credentials: 'include' }),
        ]);
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData.user) {
            set({
              sessionUser: meData.user,
              authToken: typeof meData.token === 'string' ? meData.token : null,
              loyaltyAccount: meData.loyalty || null,
              authReady: true,
            });
            if (meData.user.role === 'customer') {
              void get().fetchAccountSync();
              void get().fetchMyOrders();
            } else {
              void get().refreshAdminData();
            }
          } else {
            set({ authReady: true });
          }
        }
        if (cartRes.ok) {
          const cartData = await cartRes.json();
          if (Array.isArray(cartData.items) && cartData.items.length > 0 && get().cart.length === 0) {
            set({ cart: cartData.items });
          }
        }
      } catch {
        set({ authReady: true });
      }
    })();
    return initializePromise;
  },

  toggleDarkMode: () => {
    set((s) => {
      const next = !s.darkMode;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
      }
      return { darkMode: next };
    });
  },

  setSelectedAreaId: (id) => set({ selectedAreaId: id }),

  addToCart: (item) => {
    set((s) => {
      const existing = s.cart.find((c) => c.id === item.id);
      const nextCart = existing
        ? s.cart.map((c) =>
            c.id === item.id ? { ...c, quantity: c.quantity + item.quantity } : c
          )
        : [...s.cart, item];
      void persistCartToServer(nextCart, s.appliedCoupon?.code || null, s.authToken);
      return { cart: nextCart };
    });
  },

  updateCartQty: (lineId, qty) => {
    set((s) => {
      const nextCart =
        qty <= 0
          ? s.cart.filter((c) => c.id !== lineId)
          : s.cart.map((c) => (c.id === lineId ? { ...c, quantity: qty } : c));
      void persistCartToServer(nextCart, s.appliedCoupon?.code || null, s.authToken);
      return { cart: nextCart };
    });
  },

  removeFromCart: (lineId) => {
    set((s) => {
      const nextCart = s.cart.filter((c) => c.id !== lineId);
      void persistCartToServer(nextCart, s.appliedCoupon?.code || null, s.authToken);
      return { cart: nextCart };
    });
  },

  clearCart: () => {
    const { authToken } = get();
    set({ cart: [], appliedCoupon: null });
    void fetch('/api/cart', {
      method: 'DELETE',
      credentials: 'include',
      headers: authHeaders(authToken),
    }).catch(() => {});
  },

  setAppliedCoupon: (coupon) => set({ appliedCoupon: coupon }),

  toggleWishlist: async (productId) => {
    const { wishlistIds, sessionUser, authToken } = get();
    const exists = wishlistIds.includes(productId);
    set({
      wishlistIds: exists
        ? wishlistIds.filter((id) => id !== productId)
        : [...wishlistIds, productId],
    });
    if (sessionUser) {
      try {
        const res = await fetch('/api/account/wishlist/toggle', {
          method: 'POST',
          credentials: 'include',
          headers: authHeaders(authToken),
          body: JSON.stringify({ productId }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.wishlistIds)) {
            set({ wishlistIds: data.wishlistIds });
          }
        }
      } catch {
        // Non-fatal
      }
    }
  },

  saveAddress: async (address) => {
    const { sessionUser, authToken } = get();
    set((s) => {
      const others = address.isDefault
        ? s.addresses.map((a) => ({ ...a, isDefault: false }))
        : s.addresses;
      const idx = others.findIndex((a) => a.id === address.id);
      const next =
        idx >= 0 ? others.map((a, i) => (i === idx ? address : a)) : [...others, address];
      return { addresses: next };
    });
    if (sessionUser) {
      try {
        const res = await fetch('/api/account/addresses', {
          method: 'POST',
          credentials: 'include',
          headers: authHeaders(authToken),
          body: JSON.stringify(address),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.addresses)) {
            set({ addresses: data.addresses });
          }
        }
      } catch {
        // Non-fatal
      }
    }
  },

  deleteAddress: async (addressId) => {
    const { sessionUser, authToken } = get();
    set((s) => ({
      addresses: s.addresses.filter((a) => a.id !== addressId),
    }));
    if (sessionUser) {
      try {
        const res = await fetch(`/api/account/addresses/${encodeURIComponent(addressId)}`, {
          method: 'DELETE',
          credentials: 'include',
          headers: authHeaders(authToken),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.addresses)) {
            set({ addresses: data.addresses });
          }
        }
      } catch {
        // Non-fatal
      }
    }
  },

  markNotificationRead: async (notifId) => {
    const { sessionUser, authToken } = get();
    set((s) => ({
      notifications: s.notifications.map((n) =>
        n.id === notifId ? { ...n, isRead: true } : n
      ),
    }));
    if (sessionUser) {
      try {
        await fetch(`/api/account/notifications/${encodeURIComponent(notifId)}/read`, {
          method: 'POST',
          credentials: 'include',
          headers: authHeaders(authToken),
        });
      } catch {
        // Non-fatal
      }
    }
  },

  signInWithGoogle: async () => {
    await signInWithPopup(auth, googleAuthProvider);
  },

  logout: async () => {
    if (get().firebaseUser) {
      await signOut(auth).catch(() => {});
    }
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {});
    set({
      sessionUser: null,
      authToken: null,
      firebaseUser: null,
      loyaltyAccount: null,
      loyaltyLoading: false,
      addresses: [],
      wishlistIds: [],
      notifications: [],
    });
  },

  setSessionAuth: (token, user, loyalty) => {
    set({
      authToken: token,
      sessionUser: user,
      ...(loyalty !== undefined ? { loyaltyAccount: loyalty } : {}),
    });
    if (user.role === 'customer') {
      if (!loyalty) {
        void get().fetchLoyalty();
      }
      void get().fetchAccountSync();
      void get().fetchMyOrders();
    }
  },

  setLoyaltyAccount: (loyalty) => set({ loyaltyAccount: loyalty }),

  setOrderActionToken: (orderNumber, token) =>
    set((s) => ({
      orderActionTokens: {
        ...s.orderActionTokens,
        [orderNumber.toUpperCase()]: token,
      },
    })),

  fetchAccountSync: async () => {
    const { sessionUser, authToken } = get();
    if (!sessionUser) return;
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/account/sync', {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        set({
          addresses: Array.isArray(data.addresses) ? data.addresses : [],
          wishlistIds: Array.isArray(data.wishlistIds) ? data.wishlistIds : [],
          notifications: Array.isArray(data.notifications) ? data.notifications : [],
        });
      }
    } catch {
      // Non-fatal
    }
  },

  fetchLoyalty: async () => {
    const { authToken, sessionUser } = get();
    if (!sessionUser || sessionUser.role !== 'customer') return;
    set({ loyaltyLoading: true });
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/loyalty/me', {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        set((s) => ({
          loyaltyAccount: data.loyalty,
          loyaltyLoading: false,
          sessionUser: s.sessionUser
            ? {
                ...s.sessionUser,
                name: data.profile?.name || s.sessionUser.name,
                whatsapp: data.profile?.whatsapp || s.sessionUser.whatsapp,
              }
            : s.sessionUser,
        }));
        return;
      }
    } catch {
      // Ignore transient network errors
    }
    set({ loyaltyLoading: false });
  },

  fetchMyOrders: async () => {
    const { authToken, sessionUser } = get();
    if (!sessionUser || sessionUser.role !== 'customer') return;
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/orders/mine', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.orders)) {
        const serverOrders = data.orders as Order[];
        set((s) => {
          const map = new Map<string, Order>();
          for (const ord of s.orders) map.set(ord.id, ord);
          for (const ord of serverOrders) map.set(ord.id, ord);
          return {
            orders: Array.from(map.values()).sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt)
            ),
          };
        });
      }
    } catch {
      // Non-fatal
    }
  },

  claimLoyaltyAction: async (action, extra) => {
    const { authToken, sessionUser } = get();
    if (!sessionUser && !authToken) {
      return { ok: false, error: 'Please sign in to earn loyalty points.' };
    }
    try {
      const res = await fetch('/api/loyalty/earn-action', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(authToken),
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not claim points.' };
      }
      set((s) => ({
        loyaltyAccount: data.loyalty,
        sessionUser:
          s.sessionUser && extra?.whatsapp
            ? { ...s.sessionUser, whatsapp: extra.whatsapp }
            : s.sessionUser,
      }));
      return { ok: true, message: data.message };
    } catch {
      return { ok: false, error: 'Network error while claiming loyalty points.' };
    }
  },

  redeemLoyaltyPoints: async (points, rewardTitle) => {
    const { authToken, sessionUser } = get();
    if (!sessionUser && !authToken) {
      return { ok: false, error: 'Please sign in to redeem loyalty points.' };
    }
    try {
      const res = await fetch('/api/loyalty/redeem', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(authToken),
        body: JSON.stringify({ points, rewardTitle }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to redeem points.' };
      }
      set((s) => ({
        loyaltyAccount: data.loyalty,
        coupons: data.coupon ? [...s.coupons, data.coupon] : s.coupons,
      }));
      return { ok: true, voucher: data.voucher, coupon: data.coupon };
    } catch {
      return { ok: false, error: 'Network error while redeeming loyalty points.' };
    }
  },

  updateCustomerProfile: async (payload) => {
    const { authToken, sessionUser } = get();
    if (!sessionUser && !authToken) {
      return { ok: false, error: 'Active customer session required.' };
    }
    try {
      const res = await fetch('/api/loyalty/profile', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(authToken),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not update profile.' };
      }
      const nextName = data.user?.name || payload.name;
      const nextWhatsapp = data.user?.whatsapp || payload.whatsapp || '';
      set((s) => ({
        authToken: data.token || s.authToken,
        loyaltyAccount: data.loyalty,
        sessionUser: s.sessionUser
          ? {
              ...s.sessionUser,
              name: nextName,
              whatsapp: nextWhatsapp,
            }
          : s.sessionUser,
      }));
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while saving profile.' };
    }
  },

  refreshAdminData: async () => {
    const { authToken, sessionUser } = get();
    if (!authToken && (!sessionUser || sessionUser.role === 'customer')) return;
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/admin/overview', {
        credentials: 'include',
        headers,
      });
      if (res.status === 401 || res.status === 403) {
        if (!sessionUser?.isFirebaseUser) {
          set({ authToken: null, sessionUser: null });
        }
        return;
      }
      if (res.ok) {
        const data = await res.json();
        set({
          products: data.products,
          categories: data.categories,
          brands: data.brands,
          batches: data.batches,
          movements: data.movements,
          orders: data.orders,
          zones: data.zones,
          slots: data.slots,
          coupons: data.coupons,
          riders: data.riders,
          reviews: data.reviews,
          banners: data.banners,
          promoAnnouncement: data.promoAnnouncement || INITIAL_PROMO_ANNOUNCEMENT,
          priceDropAlerts: data.priceDropAlerts || [],
          staff: data.staff,
          rolePermissions: data.rolePermissions
            ? cloneRolePermissions(data.rolePermissions)
            : cloneRolePermissions(DEFAULT_ROLE_PERMISSIONS),
          settings: data.settings,
          gatewayAvailability: data.gatewayAvailability,
        });
      }
    } catch {
      // Transient network error ignored on polling interval
    }
  },

  dismissPromoModal: () => set({ promoModalDismissed: true }),

  setPromoAnnouncement: (promoAnnouncement) =>
    set({
      promoAnnouncement,
      promoModalDismissed: !promoAnnouncement.enabled,
    }),

  subscribePriceAlert: async (productId, email) => {
    try {
      const res = await fetch('/api/price-alerts', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, email }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to save price-drop alert.' };
      }
      set((s) => ({
        subscribedPriceAlerts: {
          ...s.subscribedPriceAlerts,
          [productId]: {
            email: email.trim().toLowerCase(),
            subscribedPricePaisa: data.alert?.subscribedPricePaisa ?? 0,
            unsubscribeToken: data.unsubscribeToken,
          },
        },
      }));
      return {
        ok: true,
        alreadySubscribed: Boolean(data.alreadySubscribed),
        subscribedPricePaisa: data.alert?.subscribedPricePaisa,
      };
    } catch {
      return { ok: false, error: 'Network error while saving price-drop alert.' };
    }
  },

  unsubscribePriceAlert: async (productId, email) => {
    const { authToken, subscribedPriceAlerts } = get();
    const unsubscribeToken = subscribedPriceAlerts[productId]?.unsubscribeToken;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/price-alerts/unsubscribe', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ productId, email, unsubscribeToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to cancel price-drop alert.' };
      }
      set((s) => {
        const next = { ...s.subscribedPriceAlerts };
        delete next[productId];
        return { subscribedPriceAlerts: next };
      });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while cancelling price-drop alert.' };
    }
  },

  updateOrdersState: (order) =>
    set((s) => {
      const exists = s.orders.some((o) => o.id === order.id);
      return {
        orders: exists
          ? s.orders.map((o) => (o.id === order.id ? order : o))
          : [order, ...s.orders],
      };
    }),

  setRolePermissions: (rolePermissions) =>
    set({ rolePermissions: cloneRolePermissions(rolePermissions) }),

  setBootstrapData: (data) => set((s) => ({ ...s, ...data })),
}));
