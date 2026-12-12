import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  calculateCartSummary,
  formatPkr,
} from '../lib/commerce';
import { printOrderInvoice } from '../lib/invoice';
import { buildWhatsAppCartOrderUrl } from '../lib/payments';
import { stripUndefinedDeep, useSmMartStore } from '../lib/storeSync';
import { Order, PaymentMethod, SM_MART_INFO } from '../lib/types';
import { ProductVisual } from './CategoryArt';
import { OrderInvoice } from './OrderInvoice';

const checkoutSchema = z.object({
  customerName: z.string().min(2, 'Enter your full name'),
  whatsapp: z.string().min(7, 'Enter a valid WhatsApp number (e.g. 03XX-XXXXXXX)'),
  email: z.string().email('Enter a valid email').optional().or(z.literal('')),
  city: z.string().min(2),
  areaId: z.string().min(1, 'Select a Haroonabad area'),
  fullAddress: z.string().min(5, 'Enter your house/street/shop address'),
  deliveryInstructions: z.string().max(300).optional(),
  deliveryDate: z.string().min(1, 'Choose a delivery date'),
  deliverySlotId: z.string().min(1, 'Choose a delivery time slot'),
  paymentMethod: z.enum(['cod', 'bank_transfer', 'jazzcash', 'easypaisa', 'safepay']),
});

type CheckoutFormValues = z.infer<typeof checkoutSchema>;

export function CartAndCheckout({
  mode,
  onNavigate,
}: {
  mode: 'cart' | 'checkout';
  onNavigate: (path: string) => void;
}) {
  const {
    cart,
    updateCartQty,
    removeFromCart,
    clearCart,
    appliedCoupon,
    setAppliedCoupon,
    zones,
    slots,
    settings,
    selectedAreaId,
    setSelectedAreaId,
    gatewayAvailability,
    sessionUser,
    authToken,
    addresses,
    updateOrdersState,
    setLoyaltyAccount,
    setOrderActionToken,
  } = useSmMartStore();

  const [couponInput, setCouponInput] = React.useState(appliedCoupon?.code || '');
  const [couponFeedback, setCouponFeedback] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = React.useState<Order | null>(null);
  const [placedOrderWhatsappUrl, setPlacedOrderWhatsappUrl] = React.useState<string | null>(null);
  const [waModalOpen, setWaModalOpen] = React.useState(false);
  const [waError, setWaError] = React.useState<string | null>(null);
  const [waSubmitting, setWaSubmitting] = React.useState(false);
  const [waCustomerName, setWaCustomerName] = React.useState('');
  const [waPhone, setWaPhone] = React.useState('');
  const [waAreaId, setWaAreaId] = React.useState('');
  const [waAddress, setWaAddress] = React.useState('');
  const [waPaymentMethod, setWaPaymentMethod] = React.useState<'cod' | 'bank_transfer'>('cod');

  React.useEffect(() => {
    if (appliedCoupon?.code) {
      setCouponInput(appliedCoupon.code);
    }
  }, [appliedCoupon?.code]);

  const selectedZone = zones.find((z) => z.id === selectedAreaId) || zones[0] || null;
  const summary = calculateCartSummary(cart, appliedCoupon, selectedZone, settings);
  const defaultAddress = addresses.find((a) => a.isDefault) || addresses[0];
  const tomorrowIso = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const form = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      customerName: defaultAddress?.recipientName || sessionUser?.name || '',
      whatsapp: defaultAddress?.whatsapp || sessionUser?.whatsapp || '',
      email: sessionUser?.email || '',
      city: 'Haroonabad',
      areaId: defaultAddress?.areaId || selectedAreaId,
      fullAddress: defaultAddress?.fullAddress || '',
      deliveryInstructions: '',
      deliveryDate: tomorrowIso,
      deliverySlotId: slots.find((s) => s.isActive)?.id || '',
      paymentMethod: 'cod',
    },
  });

  const watchedAreaId = form.watch('areaId');
  React.useEffect(() => {
    if (watchedAreaId && watchedAreaId !== selectedAreaId) {
      setSelectedAreaId(watchedAreaId);
    }
  }, [watchedAreaId, selectedAreaId, setSelectedAreaId]);

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponFeedback(null);
    if (!couponInput.trim()) return;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: couponInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCouponFeedback(data.error || 'Invalid coupon.');
        setAppliedCoupon(null);
      } else {
        setAppliedCoupon(data.coupon);
        setCouponFeedback(`Coupon ${data.coupon.code} applied.`);
      }
    } catch {
      setCouponFeedback('Could not validate coupon.');
    }
  };

  const submitOrderToServer = async (
    values: CheckoutFormValues,
    orderSource: 'storefront' | 'whatsapp'
  ): Promise<Order | null> => {
    const cartSnapshot = [...cart];
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...values,
        orderSource,
        couponCode: appliedCoupon?.code,
        items: cartSnapshot.map((c) => ({
          productId: c.productId,
          variantId: c.variantId,
          variantLabel: c.variantLabel,
          unitPricePaisa: c.unitPricePaisa,
          quantity: c.quantity,
          estimatedWeightGrams: c.estimatedWeightGrams,
        })),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not complete order.');
    }

    const createdOrder = data.order as Order;
    if (typeof data.actionToken === 'string' && data.actionToken) {
      setOrderActionToken(createdOrder.orderNumber, data.actionToken);
    }

    updateOrdersState(createdOrder);
    if (data.loyalty) {
      setLoyaltyAccount(data.loyalty);
    }
    if (orderSource === 'whatsapp') {
      const zoneName = zones.find((z) => z.id === values.areaId)?.areaName || 'Haroonabad';
      setPlacedOrderWhatsappUrl(
        buildWhatsAppCartOrderUrl(cartSnapshot, zoneName, formatPkr(createdOrder.finalTotalPaisa), {
          orderNumber: createdOrder.orderNumber,
          customerName: createdOrder.customerName,
          whatsapp: createdOrder.whatsapp,
          fullAddress: createdOrder.fullAddress,
          paymentMethod: createdOrder.paymentMethod,
        })
      );
    } else {
      setPlacedOrderWhatsappUrl(null);
    }
    clearCart();
    setPlacedOrder(createdOrder);
    return createdOrder;
  };

  const onSubmitCheckout = async (values: CheckoutFormValues) => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitOrderToServer(values, 'storefront');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckoutViaWhatsApp = async () => {
    setSubmitError(null);
    const valid = await form.trigger();
    if (!valid) {
      setSubmitError('Please fill in your name, WhatsApp number, and Haroonabad address above to place your WhatsApp order.');
      return;
    }
    setSubmitting(true);
    try {
      await submitOrderToServer(form.getValues(), 'whatsapp');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'WhatsApp order failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const openWaCartModal = () => {
    setWaError(null);
    setWaCustomerName(defaultAddress?.recipientName || sessionUser?.name || '');
    setWaPhone(defaultAddress?.whatsapp || sessionUser?.whatsapp || '');
    setWaAreaId(selectedAreaId || zones[0]?.id || '');
    setWaAddress(defaultAddress?.fullAddress || '');
    setWaModalOpen(true);
  };

  const handleSubmitWaCartModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaError(null);
    if (waCustomerName.trim().length < 2) {
      setWaError('Please enter your full name.');
      return;
    }
    if (waPhone.replace(/\D/g, '').length < 7) {
      setWaError('Please enter a valid WhatsApp phone number.');
      return;
    }
    if (waAddress.trim().length < 5) {
      setWaError('Please enter your Haroonabad house, street, or landmark address.');
      return;
    }
    const activeSlot = slots.find((s) => s.isActive)?.id || slots[0]?.id || 'slot_morning';
    setWaSubmitting(true);
    try {
      await submitOrderToServer(
        {
          customerName: waCustomerName.trim(),
          whatsapp: waPhone.trim(),
          email: sessionUser?.email || '',
          city: 'Haroonabad',
          areaId: waAreaId || selectedAreaId || zones[0]?.id || '',
          fullAddress: waAddress.trim(),
          deliveryInstructions: 'Ordered via WhatsApp Express Checkout',
          deliveryDate: tomorrowIso,
          deliverySlotId: activeSlot,
          paymentMethod: waPaymentMethod,
        },
        'whatsapp'
      );
      setWaModalOpen(false);
    } catch (err) {
      setWaError(err instanceof Error ? err.message : 'Could not create WhatsApp order.');
    } finally {
      setWaSubmitting(false);
    }
  };

  if (placedOrder) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <CheckCircle2 className="w-10 h-10 text-[#4D8B1E] dark:text-[#9FD35B] shrink-0" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0B7FA3] dark:text-[#44C4E8]">
                  Order Confirmed
                </p>
                <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-50">
                  Order {placedOrder.orderNumber}
                </h1>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Thank you, {placedOrder.customerName}. Your SM MART Haroonabad order has been queued for picking.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={printOrderInvoice}
              data-testid="checkout-print-invoice-btn"
              className="px-4 py-2.5 rounded-lg bg-[#168A4A] hover:bg-[#11703B] text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save Invoice PDF</span>
            </button>
          </div>

          {placedOrder.paymentMethod === 'bank_transfer' && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {SM_MART_INFO.bankTransferNotice}
              </p>
              <a
                href={buildWhatsAppUrl('payment', placedOrder.orderNumber)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Confirm Payment on WhatsApp ({SM_MART_INFO.whatsappDisplay})</span>
              </a>
            </div>
          )}

          {placedOrder.loyaltyPointsEarned && placedOrder.loyaltyPointsEarned > 0 && (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm">
                <Award className="w-5 h-5 text-[#468619] dark:text-[#9FD35B] shrink-0" />
                <div>
                  <p className="font-bold text-emerald-900 dark:text-emerald-200">
                    Earned +{placedOrder.loyaltyPointsEarned} SM MART Loyalty Points
                  </p>
                  <p className="text-xs text-emerald-800/85 dark:text-emerald-300/85">
                    Redeem points anytime for Rs. checkout vouchers in your profile.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/account/profile')}
                className="px-3.5 py-2 rounded-lg bg-[#468619] hover:bg-[#3A7014] text-white text-xs font-semibold"
              >
                View Points in Profile
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {placedOrderWhatsappUrl && (
              <a
                href={placedOrderWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 rounded-lg bg-[#468619] hover:bg-[#3A7014] text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Send Order on WhatsApp ({SM_MART_INFO.whatsappDisplay})</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => onNavigate(`/track/${placedOrder.orderNumber}`)}
              className="px-5 py-2.5 rounded-lg sm-brand-gradient text-white text-sm font-semibold"
            >
              Track Order Live
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className="px-5 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              Continue Shopping
            </button>
          </div>
        </div>

        <OrderInvoice order={placedOrder} showPrintButton={true} />
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <ShoppingBag className="w-10 h-10 text-zinc-400 mx-auto" />
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          Your Shopping Cart is Empty
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Add fresh fruits, rashan staples, dairy, and daily essentials from SM MART.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="px-5 py-2.5 rounded-lg sm-brand-gradient text-white text-sm font-semibold"
        >
          Shop All Groceries
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            {mode === 'cart' ? 'Shopping Cart' : 'Checkout — Haroonabad Delivery'}
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {cart.length} item line{cart.length === 1 ? '' : 's'} · Prices in Pakistani Rupees (PKR)
          </p>
        </div>

        {mode === 'checkout' && (
          <button
            type="button"
            onClick={() => onNavigate('/cart')}
            className="text-sm font-medium text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
          >
            Edit Cart
          </button>
        )}
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Cart Items OR Checkout Form */}
        <div className="lg:col-span-8 space-y-4">
          {mode === 'cart' ? (
            <>
              {cart.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-16 rounded-lg overflow-hidden bg-zinc-50 dark:bg-zinc-950 shrink-0">
                      <ProductVisual
                        imageUrl={item.imageUrl}
                        title={item.productName}
                        className="w-full h-full"
                      />
                    </div>
                    <div>
                      <a
                        href={`/product/${item.productSlug}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(`/product/${item.productSlug}`);
                        }}
                        className="font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#0B7FA3]"
                      >
                        {item.productName}
                      </a>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {item.variantLabel} · {formatPkr(item.unitPricePaisa)} each
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <div className="inline-flex items-center border border-zinc-200 dark:border-zinc-700 rounded-lg">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.productName}`}
                        onClick={() => updateCartQty(item.id, item.quantity - 1)}
                        className="w-9 h-9 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-l-lg"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-9 text-center text-sm font-mono font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.productName}`}
                        onClick={() => updateCartQty(item.id, item.quantity + 1)}
                        className="w-9 h-9 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-r-lg"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="w-24 text-right font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {formatPkr(item.unitPricePaisa * item.quantity)}
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove ${item.productName}`}
                      onClick={() => removeFromCart(item.id)}
                      className="p-2 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <form
              id="checkout-form"
              onSubmit={form.handleSubmit(onSubmitCheckout)}
              className="space-y-6 p-6 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  1. Customer &amp; Haroonabad Delivery Details
                </h2>
                <span className="text-xs text-zinc-500">
                  {sessionUser ? `Signed in as ${sessionUser.name}` : 'Guest Checkout Enabled'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="co-name" className="block text-xs font-semibold mb-1">
                    Full Name *
                  </label>
                  <input
                    id="co-name"
                    {...form.register('customerName')}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  />
                  {form.formState.errors.customerName && (
                    <p className="mt-1 text-xs text-rose-600">
                      {form.formState.errors.customerName.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="co-whatsapp" className="block text-xs font-semibold mb-1">
                    WhatsApp Contact Number *
                  </label>
                  <input
                    id="co-whatsapp"
                    placeholder="03XX-XXXXXXX"
                    {...form.register('whatsapp')}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  />
                  {form.formState.errors.whatsapp && (
                    <p className="mt-1 text-xs text-rose-600">
                      {form.formState.errors.whatsapp.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="co-email" className="block text-xs font-semibold mb-1">
                    Email (Optional for Guest)
                  </label>
                  <input
                    id="co-email"
                    type="email"
                    {...form.register('email')}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="co-city" className="block text-xs font-semibold mb-1">
                    City *
                  </label>
                  <input
                    id="co-city"
                    readOnly
                    {...form.register('city')}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-600 dark:text-zinc-300"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="co-area" className="block text-xs font-semibold mb-1">
                    Haroonabad Delivery Area *
                  </label>
                  <select
                    id="co-area"
                    {...form.register('areaId')}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id} disabled={!z.deliveryAvailable}>
                        {z.areaName}
                        {!z.deliveryAvailable
                          ? ' (Delivery Unavailable)'
                          : z.rulesConfirmed && z.chargePaisa !== null
                            ? ` — ${formatPkr(z.chargePaisa)}`
                            : ' — Fee Pending Admin Confirmation'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="co-address" className="block text-xs font-semibold mb-1">
                    Full Street / House / Landmark Address *
                  </label>
                  <input
                    id="co-address"
                    placeholder="House / Street / Mohalla near landmark..."
                    {...form.register('fullAddress')}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  />
                  {form.formState.errors.fullAddress && (
                    <p className="mt-1 text-xs text-rose-600">
                      {form.formState.errors.fullAddress.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="co-date" className="block text-xs font-semibold mb-1">
                    Delivery Date *
                  </label>
                  <input
                    id="co-date"
                    type="date"
                    {...form.register('deliveryDate')}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="co-slot" className="block text-xs font-semibold mb-1">
                    Delivery Time Slot *
                  </label>
                  <select
                    id="co-slot"
                    {...form.register('deliverySlotId')}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  >
                    {slots
                      .filter((s) => s.isActive)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="co-notes" className="block text-xs font-semibold mb-1">
                    Delivery Instructions (Optional)
                  </label>
                  <textarea
                    id="co-notes"
                    rows={2}
                    {...form.register('deliveryInstructions')}
                    placeholder="Gate instructions, ripeness preference, or substitution notes..."
                    className="w-full p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  2. Payment Method
                </h2>
                <div className="space-y-2.5">
                  {(
                    [
                      'cod',
                      'bank_transfer',
                      'jazzcash',
                      'easypaisa',
                      'safepay',
                    ] as PaymentMethod[]
                  ).map((methodKey) => {
                    const gw = gatewayAvailability[methodKey];
                    const selected = form.watch('paymentMethod') === methodKey;
                    return (
                      <label
                        key={methodKey}
                        className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors ${
                          !gw.enabled
                            ? 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 opacity-60 cursor-not-allowed'
                            : selected
                              ? 'bg-cyan-50/70 dark:bg-cyan-950/40 border-[#0B7FA3] cursor-pointer'
                              : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 cursor-pointer'
                        }`}
                      >
                        <input
                          type="radio"
                          value={methodKey}
                          disabled={!gw.enabled}
                          {...form.register('paymentMethod')}
                          className="mt-1 accent-[#0B7FA3]"
                        />
                        <div className="text-sm">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {gw.label}
                          </span>
                          {'notice' in gw && gw.notice && (
                            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                              {gw.notice}
                            </p>
                          )}
                          {'reason' in gw && gw.reason && (
                            <p className="mt-0.5 text-xs text-zinc-500">
                              {gw.reason}
                            </p>
                          )}
                          {methodKey === 'cod' && (
                            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                              Pay final weighed bill in cash to SM MART Haroonabad rider upon delivery.
                            </p>
                          )}
                          {methodKey === 'bank_transfer' && selected && (
                            <a
                              href={buildWhatsAppUrl('payment')}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp {SM_MART_INFO.whatsappDisplay} (WhatsApp Only)</span>
                            </a>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {submitError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !summary.meetsMinimumOrder}
                className="w-full h-11 rounded-lg sm-brand-gradient disabled:opacity-50 text-white text-sm font-semibold transition-all"
              >
                {submitting
                  ? 'Placing Order...'
                  : `Place Order · ${formatPkr(summary.totalPaisa)}`}
              </button>
            </form>
          )}
        </div>

        {/* Right: Order & Delivery Summary */}
        <aside className="lg:col-span-4 space-y-4 p-6 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 sticky top-24">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
            Order Summary
          </h2>

          {/* Coupon Form */}
          <form onSubmit={handleApplyCoupon} className="flex gap-2">
            <label htmlFor="coupon-code" className="sr-only">
              Coupon code
            </label>
            <div className="relative flex-1">
              <input
                id="coupon-code"
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Promo code (e.g. SMFRESH5)"
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs uppercase"
              />
              <Tag className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
            <button
              type="submit"
              className="h-9 px-3 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
            >
              Apply
            </button>
          </form>
          {appliedCoupon && (
            <div className="flex items-center justify-between gap-2 text-xs text-[#468619] dark:text-[#9FD35B] font-medium">
              <span>Active code: {appliedCoupon.code}</span>
              <button
                type="button"
                onClick={() => {
                  setAppliedCoupon(null);
                  setCouponInput('');
                  setCouponFeedback(null);
                }}
                className="underline text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              >
                Remove
              </button>
            </div>
          )}
          {couponFeedback && (
            <p className="text-xs text-[#0B7FA3] dark:text-[#44C4E8]">
              {couponFeedback}
            </p>
          )}
          {summary.couponError && (
            <p className="text-xs text-rose-600">{summary.couponError}</p>
          )}

          {/* Area Selector in Cart */}
          {mode === 'cart' && (
            <div>
              <label htmlFor="cart-area-select" className="block text-xs font-semibold mb-1">
                Haroonabad Delivery Area
              </label>
              <select
                id="cart-area-select"
                value={selectedAreaId}
                onChange={(e) => setSelectedAreaId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.areaName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <dl className="space-y-2.5 pt-3 border-t border-zinc-200 dark:border-zinc-800 text-sm">
            <div className="flex justify-between">
              <dt className="text-zinc-600 dark:text-zinc-400">Subtotal</dt>
              <dd className="font-mono font-semibold tabular-nums">
                {formatPkr(summary.subtotalPaisa)}
              </dd>
            </div>
            {summary.discountPaisa > 0 && (
              <div className="flex justify-between text-[#4D8B1E] dark:text-[#9FD35B]">
                <dt>Coupon Discount</dt>
                <dd className="font-mono font-semibold tabular-nums">
                  -{formatPkr(summary.discountPaisa)}
                </dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-zinc-600 dark:text-zinc-400">
                Delivery ({selectedZone?.areaName || 'Haroonabad'})
              </dt>
              <dd className="font-mono font-semibold tabular-nums text-right">
                {summary.deliveryFeeConfirmed
                  ? summary.deliveryFeePaisa === 0
                    ? 'Free'
                    : formatPkr(summary.deliveryFeePaisa)
                  : 'Pending Admin Config'}
              </dd>
            </div>
            <div className="flex justify-between pt-3 border-t border-zinc-200 dark:border-zinc-800 text-base font-bold text-zinc-900 dark:text-zinc-50">
              <dt>Estimated Total</dt>
              <dd className="font-mono tabular-nums">{formatPkr(summary.totalPaisa)}</dd>
            </div>
          </dl>

          {!summary.deliveryFeeConfirmed && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Delivery charges for Haroonabad areas are set by the Store Administrator. Once confirmed in Admin Settings, exact charges appear here automatically.
            </p>
          )}

          {!summary.meetsMinimumOrder && summary.minOrderPaisa !== null && (
            <p className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
              Minimum order for {selectedZone?.areaName} is{' '}
              {formatPkr(summary.minOrderPaisa)}.
            </p>
          )}

          {mode === 'cart' && (
            <button
              type="button"
              onClick={() => onNavigate('/checkout')}
              className="w-full h-11 rounded-lg sm-brand-gradient text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {mode === 'cart' ? (
            <button
              type="button"
              onClick={openWaCartModal}
              className="w-full h-10 rounded-lg border border-[#0B7FA3] text-[#0B7FA3] dark:text-[#44C4E8] hover:bg-cyan-50 dark:hover:bg-cyan-950/40 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Order via WhatsApp ({SM_MART_INFO.whatsappDisplay})</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || !summary.meetsMinimumOrder}
              onClick={() => void handleCheckoutViaWhatsApp()}
              className="w-full h-10 rounded-lg border border-[#0B7FA3] text-[#0B7FA3] dark:text-[#44C4E8] hover:bg-cyan-50 dark:hover:bg-cyan-950/40 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Order / Confirm via WhatsApp ({SM_MART_INFO.whatsappDisplay})</span>
            </button>
          )}
        </aside>
      </div>

      {/* Centered WhatsApp Express Checkout Modal */}
      {waModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wa-express-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h2 id="wa-express-title" className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  Order via WhatsApp
                </h2>
                <p className="text-xs text-zinc-500">
                  Your order is logged in SM MART and prepared with a live Order ID.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close WhatsApp order modal"
                onClick={() => setWaModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitWaCartModal} className="p-6 space-y-4 text-xs">
              <div>
                <label htmlFor="wa-modal-name" className="block font-semibold mb-1">
                  Full Name *
                </label>
                <input
                  id="wa-modal-name"
                  required
                  value={waCustomerName}
                  onChange={(e) => setWaCustomerName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                />
              </div>

              <div>
                <label htmlFor="wa-modal-phone" className="block font-semibold mb-1">
                  WhatsApp Phone *
                </label>
                <input
                  id="wa-modal-phone"
                  required
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="03XX-XXXXXXX"
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                />
              </div>

              <div>
                <label htmlFor="wa-modal-area" className="block font-semibold mb-1">
                  Haroonabad Area *
                </label>
                <select
                  id="wa-modal-area"
                  value={waAreaId}
                  onChange={(e) => setWaAreaId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id} disabled={!z.deliveryAvailable}>
                      {z.areaName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="wa-modal-address" className="block font-semibold mb-1">
                  Full Haroonabad Address *
                </label>
                <input
                  id="wa-modal-address"
                  required
                  value={waAddress}
                  onChange={(e) => setWaAddress(e.target.value)}
                  placeholder="House / Street / Mohalla near landmark"
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                />
              </div>

              <div>
                <label htmlFor="wa-modal-pay" className="block font-semibold mb-1">
                  Payment Method
                </label>
                <select
                  id="wa-modal-pay"
                  value={waPaymentMethod}
                  onChange={(e) => setWaPaymentMethod(e.target.value as 'cod' | 'bank_transfer')}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                >
                  <option value="cod">Cash on Delivery (COD)</option>
                  <option value="bank_transfer">Bank Transfer (Confirm via WhatsApp)</option>
                </select>
              </div>

              {waError && <p className="text-xs text-rose-600 font-medium">{waError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setWaModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={waSubmitting}
                  className="px-4 py-2 rounded-lg sm-brand-gradient text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{waSubmitting ? 'Saving Order...' : `Confirm & Send (${formatPkr(summary.totalPaisa)})`}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
