import React from 'react';
import {
  Award,
  Bell,
  CheckCircle2,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  Printer,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import { buildWhatsAppUrl, formatPkr } from '../lib/commerce';
import { useSmMartStore } from '../lib/storeSync';
import { getOrderTrackingStage, PublicOrderTracking } from '../lib/tracking';
import { Order } from '../lib/types';
import { BrandLogo } from './BrandLogo';
import { LoyaltyModule } from './LoyaltyModule';
import { OrderInvoice } from './OrderInvoice';

export function CustomerAccountPages({
  mode,
  trackOrderNumber,
  onNavigate,
}: {
  mode:
    | 'login'
    | 'register'
    | 'forgot'
    | 'account'
    | 'orders'
    | 'track'
    | 'addresses'
    | 'profile';
  trackOrderNumber?: string;
  onNavigate: (path: string) => void;
}) {
  const {
    sessionUser,
    authToken,
    setSessionAuth,
    signInWithGoogle,
    logout,
    orders,
    zones,
    addresses,
    saveAddress,
    deleteAddress,
    notifications,
    markNotificationRead,
    updateOrdersState,
    loyaltyAccount,
    fetchLoyalty,
    fetchMyOrders,
    updateCustomerProfile,
    selectedAreaId,
    orderActionTokens,
  } = useSmMartStore();

  // Auth forms
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [whatsapp, setWhatsapp] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [authMessage, setAuthMessage] = React.useState<string | null>(null);

  // Profile form state
  const [profileName, setProfileName] = React.useState(sessionUser?.name || '');
  const [profileWhatsapp, setProfileWhatsapp] = React.useState(sessionUser?.whatsapp || '');
  const [profileAreaId, setProfileAreaId] = React.useState(
    loyaltyAccount?.preferredAreaId || selectedAreaId || zones[0]?.id || ''
  );
  const [profileNotice, setProfileNotice] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savingProfile, setSavingProfile] = React.useState(false);

  // Order Tracking
  const [trackInput, setTrackInput] = React.useState(trackOrderNumber || '');
  const [trackedOrder, setTrackedOrder] = React.useState<PublicOrderTracking | null>(null);
  const [trackError, setTrackError] = React.useState<string | null>(null);
  const [actionVerifyWhatsapp, setActionVerifyWhatsapp] = React.useState('');
  const [actionFeedback, setActionFeedback] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [invoiceOrder, setInvoiceOrder] = React.useState<Order | null>(null);

  // Saved address form
  const [addrLabel, setAddrLabel] = React.useState('Home');
  const [addrRecipient, setAddrRecipient] = React.useState('');
  const [addrWhatsapp, setAddrWhatsapp] = React.useState('');
  const [addrAreaId, setAddrAreaId] = React.useState(zones[0]?.id || '');
  const [addrFull, setAddrFull] = React.useState('');

  React.useEffect(() => {
    if (trackOrderNumber) {
      setTrackInput(trackOrderNumber);
      void lookupOrder(trackOrderNumber);
    }
  }, [trackOrderNumber]);

  React.useEffect(() => {
    if (authToken && sessionUser?.role === 'customer') {
      if (!loyaltyAccount) {
        void fetchLoyalty();
      }
      if (mode === 'account' || mode === 'orders' || mode === 'track') {
        void fetchMyOrders();
      }
    }
  }, [authToken, sessionUser?.role, loyaltyAccount, fetchLoyalty, fetchMyOrders, mode]);

  React.useEffect(() => {
    if (sessionUser?.name) setProfileName(sessionUser.name);
    if (sessionUser?.whatsapp) setProfileWhatsapp(sessionUser.whatsapp);
    if (loyaltyAccount?.preferredAreaId) setProfileAreaId(loyaltyAccount.preferredAreaId);
  }, [sessionUser?.name, sessionUser?.whatsapp, loyaltyAccount?.preferredAreaId]);

  async function lookupOrder(num: string) {
    const cleaned = num.trim().replace(/^#+/, '').toUpperCase();
    if (!cleaned) return;
    setTrackError(null);
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/orders/track/${encodeURIComponent(cleaned)}`);
      const data = await res.json();
      if (!res.ok || !data.tracking) {
        setTrackedOrder(null);
        setTrackError(data.error || 'Order not found.');
      } else {
        setTrackedOrder(data.tracking as PublicOrderTracking);
      }
    } catch {
      setTrackError('Unable to check order status right now.');
    }
  }

  const handleCustomerAction = async (
    orderNumber: string,
    action: 'request_cancel' | 'approve_price_change' | 'request_return'
  ) => {
    setActionFeedback(null);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const tokenForOrder = orderActionTokens[orderNumber.toUpperCase()];
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(orderNumber)}/customer-action`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action,
            ...(tokenForOrder ? { actionToken: tokenForOrder } : {}),
            ...(actionVerifyWhatsapp.trim() ? { whatsapp: actionVerifyWhatsapp.trim() } : {}),
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionFeedback({
          type: 'error',
          text: data.error || 'Unable to update order right now.',
        });
        return;
      }
      if (data.order) {
        updateOrdersState(data.order);
      }
      if (data.tracking && trackedOrder?.orderNumber === orderNumber) {
        setTrackedOrder(data.tracking as PublicOrderTracking);
      }
      setActionFeedback({
        type: 'success',
        text:
          action === 'request_cancel'
            ? 'Cancellation request sent to SM MART store team.'
            : action === 'approve_price_change'
              ? 'Updated bill total approved.'
              : 'Return / refund request submitted.',
      });
    } catch {
      setActionFeedback({
        type: 'error',
        text: 'Network error while updating order.',
      });
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthMessage(null);
    const endpoint =
      mode === 'register'
        ? '/api/auth/register'
        : mode === 'forgot'
          ? '/api/auth/forgot-password'
          : '/api/auth/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, whatsapp, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      if (mode === 'forgot') {
        setAuthMessage(data.message);
        return;
      }
      setSessionAuth(data.token, { ...data.user, isFirebaseUser: false });
      onNavigate('/account');
    } catch {
      setAuthError('Network error during authentication.');
    }
  };

  if (mode === 'track') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            Track Your Order
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Enter your SM MART order number (e.g. SMM-2026-000001) to view real-time picking, weighing, and Haroonabad rider status.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void lookupOrder(trackInput);
          }}
          className="flex gap-2.5"
        >
          <label htmlFor="track-order-input" className="sr-only">
            Order Number
          </label>
          <input
            id="track-order-input"
            type="text"
            value={trackInput}
            onChange={(e) => setTrackInput(e.target.value)}
            placeholder="SMM-2026-000001"
            className="flex-1 h-11 px-4 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-sm uppercase"
          />
          <button
            type="submit"
            className="h-11 px-5 rounded-lg sm-brand-gradient text-white text-sm font-semibold inline-flex items-center gap-2 transition-all"
          >
            <Search className="w-4 h-4" />
            <span>Track</span>
          </button>
        </form>

        {trackError && (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
            {trackError}
          </div>
        )}

        {trackedOrder && (
          <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <div>
                <p className="text-xs text-zinc-500">Order Number</p>
                <h2 className="text-2xl font-bold font-mono text-zinc-900 dark:text-zinc-50">
                  {trackedOrder.orderNumber}
                </h2>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  {trackedOrder.areaName} · {trackedOrder.deliverySlotLabel} ({trackedOrder.deliveryDate})
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-zinc-500">Current Status</p>
                <p className="text-sm font-bold uppercase text-[#0B7FA3] dark:text-[#44C4E8]">
                  {getOrderTrackingStage(trackedOrder.status).label}
                </p>
                <p className="mt-1 font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {formatPkr(trackedOrder.finalTotalPaisa)}
                </p>
              </div>
            </div>

            {trackedOrder.priceChangeHistory.some(
              (p) => p.requiresCustomerApproval && !p.approvedByCustomer
            ) && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-amber-900 dark:text-amber-200">
                  <strong>Weight / Substitution Price Update:</strong> Order total updated to{' '}
                  {formatPkr(trackedOrder.finalTotalPaisa)} after packing scale check.
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleCustomerAction(
                      trackedOrder.orderNumber,
                      'approve_price_change'
                    )
                  }
                  className="px-3.5 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold"
                >
                  Approve Updated Bill
                </button>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Fulfillment Timeline
              </h3>
              <ol className="space-y-3">
                {trackedOrder.statusHistory.map((ev, i) => (
                  <li key={i} className="flex items-start gap-3 text-xs">
                    <CheckCircle2 className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100 capitalize">
                        {ev.status.replace(/_/g, ' ')}
                      </p>
                      <p className="text-zinc-600 dark:text-zinc-400">{ev.note}</p>
                      <p className="text-zinc-400 font-mono mt-0.5">
                        {new Date(ev.timestamp).toLocaleString()} · {ev.actor}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {!authToken &&
              trackedOrder &&
              !orderActionTokens[trackedOrder.orderNumber.toUpperCase()] &&
              ((!['delivered', 'cancelled', 'refunded'].includes(trackedOrder.status) &&
                !trackedOrder.cancellationRequested) ||
                trackedOrder.priceChangeHistory.some(
                  (p) => p.requiresCustomerApproval && !p.approvedByCustomer
                )) && (
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-3 text-xs">
                  <label htmlFor="track-verify-wa" className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Confirm Order WhatsApp to Approve/Cancel:
                  </label>
                  <input
                    id="track-verify-wa"
                    type="tel"
                    value={actionVerifyWhatsapp}
                    onChange={(e) => setActionVerifyWhatsapp(e.target.value)}
                    placeholder="03XX-XXXXXXX"
                    className="h-9 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>
              )}

            {actionFeedback && (
              <p
                className={`text-xs font-semibold ${
                  actionFeedback.type === 'success'
                    ? 'text-[#468619] dark:text-[#9FD35B]'
                    : 'text-rose-600'
                }`}
              >
                {actionFeedback.text}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
              {(() => {
                const matchedOrder = orders.find(
                  (o) => o.orderNumber.toUpperCase() === trackedOrder.orderNumber.toUpperCase()
                );
                if (!matchedOrder) return null;
                return (
                  <button
                    type="button"
                    onClick={() => setInvoiceOrder(matchedOrder)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#168A4A] hover:bg-[#11703B] text-white text-xs font-semibold transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>View / Print Invoice</span>
                  </button>
                );
              })()}

              <a
                href={buildWhatsAppUrl('order', trackedOrder.orderNumber)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#468619] hover:bg-[#3A7014] text-white text-xs font-semibold transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp Order Inquiry</span>
              </a>

              {!['delivered', 'cancelled', 'refunded'].includes(trackedOrder.status) &&
                !trackedOrder.cancellationRequested && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleCustomerAction(
                        trackedOrder.orderNumber,
                        'request_cancel'
                      )
                    }
                    className="px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Request Cancellation
                  </button>
                )}
            </div>
          </div>
        )}

        {invoiceOrder && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Invoice for ${invoiceOrder.orderNumber}`}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          >
            <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl print:max-h-none print:overflow-visible">
              <OrderInvoice order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'login' || mode === 'register' || mode === 'forgot') {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="p-7 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-6">
          <div className="flex items-center gap-4">
            <BrandLogo variant="full" size="sm" />
            <div>
              <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                {mode === 'register'
                  ? 'Create SM MART Account'
                  : mode === 'forgot'
                    ? 'Reset Password'
                    : 'Customer Sign In'}
              </h1>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Save Haroonabad delivery addresses, track orders, and manage wishlists.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              setAuthError(null);
              try {
                await signInWithGoogle();
                onNavigate('/account');
              } catch (err) {
                const code =
                  typeof err === 'object' && err !== null && 'code' in err
                    ? String((err as { code?: unknown }).code)
                    : '';
                if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
                  setAuthError('Google Sign-In was cancelled before completion.');
                } else if (code === 'auth/popup-blocked') {
                  setAuthError('Pop-up blocked by your browser. Please allow pop-ups or sign in with email.');
                } else if (code === 'auth/network-request-failed') {
                  setAuthError('Network error while contacting Google Sign-In. Please check your connection.');
                } else if (code === 'auth/unauthorized-domain') {
                  setAuthError('This domain is not yet authorized in Firebase Authentication settings.');
                } else {
                  setAuthError(
                    err instanceof Error ? err.message : 'Google Sign-In failed.'
                  );
                }
              }
            }}
            className="w-full h-10 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            Continue with Google
          </button>

          <div className="relative text-center text-xs text-zinc-400">
            <span className="bg-white dark:bg-zinc-900 px-2 relative z-10">
              or with email
            </span>
            <div className="absolute inset-x-0 top-1/2 border-t border-zinc-200 dark:border-zinc-800" />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-semibold mb-1">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="auth-wa" className="block text-xs font-semibold mb-1">
                    WhatsApp Number
                  </label>
                  <input
                    id="auth-wa"
                    required
                    placeholder="03XX-XXXXXXX"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold mb-1">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <label htmlFor="auth-pass" className="block text-xs font-semibold mb-1">
                  Password
                </label>
                <input
                  id="auth-pass"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                />
              </div>
            )}

            {authError && (
              <p className="text-xs text-rose-600">{authError}</p>
            )}
            {authMessage && (
              <p className="text-xs text-[#468619] dark:text-[#9FD35B]">
                {authMessage}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-10 rounded-lg sm-brand-gradient text-white text-sm font-semibold transition-all"
            >
              {mode === 'register'
                ? 'Register'
                : mode === 'forgot'
                  ? 'Send Recovery Instructions'
                  : 'Sign In'}
            </button>
          </form>

          <div className="flex flex-wrap justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            {mode !== 'login' ? (
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
              >
                Back to Sign In
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
              >
                Create an account
              </button>
            )}
            {mode !== 'forgot' && (
              <button
                type="button"
                onClick={() => onNavigate('/forgot-password')}
                className="hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Protected Account Views
  if (!sessionUser) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <User className="w-10 h-10 text-zinc-400 mx-auto" />
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
          Sign in to View Your Account
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Access your orders, Haroonabad addresses, wishlist, and invoices.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/login')}
          className="px-5 py-2.5 rounded-lg sm-brand-gradient text-white text-sm font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  const myOrders = orders.filter(
    (o) =>
      o.userId === sessionUser.id ||
      (sessionUser.email && o.email.toLowerCase() === sessionUser.email.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            Welcome, {sessionUser.name}
          </h1>
          <p className="text-xs text-zinc-500 mt-1">{sessionUser.email}</p>
        </div>

        <button
          type="button"
          onClick={async () => {
            await logout();
            onNavigate('/');
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <aside className="lg:col-span-3 space-y-1">
          {[
            { label: 'Dashboard Overview', path: '/account' },
            { label: 'My Orders & Invoices', path: '/account/orders' },
            { label: 'Saved Addresses', path: '/account/addresses' },
            { label: 'My Profile', path: '/account/profile' },
            { label: 'Wishlist', path: '/wishlist' },
          ].map((nav) => (
            <button
              key={nav.path}
              type="button"
              onClick={() => onNavigate(nav.path)}
              className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                (mode === 'account' && nav.path === '/account') ||
                (mode === 'orders' && nav.path === '/account/orders') ||
                (mode === 'addresses' && nav.path === '/account/addresses') ||
                (mode === 'profile' && nav.path === '/account/profile')
                  ? 'bg-cyan-50 dark:bg-cyan-950/60 text-[#086380] dark:text-[#44C4E8]'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </aside>

        <div className="lg:col-span-9 space-y-6">
          {mode === 'account' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <p className="text-xs text-zinc-500">Total Orders</p>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums">
                    {myOrders.length}
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <p className="text-xs text-zinc-500">Saved Addresses</p>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums">
                    {addresses.length}
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <p className="text-xs text-zinc-500">Unread Alerts</p>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums">
                    {notifications.filter((n) => !n.isRead).length}
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-cyan-50/60 dark:bg-cyan-950/30 border border-[#0B7FA3]/30 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#0B7FA3] dark:text-[#44C4E8] flex items-center gap-1">
                      <Award className="w-3.5 h-3.5" />
                      <span>Loyalty Points</span>
                    </p>
                    <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50">
                      {loyaltyAccount?.pointsBalance ?? 0} pts
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/account/profile')}
                    className="text-left text-xs font-semibold text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
                  >
                    Earn &amp; Redeem Points →
                  </button>
                </div>
              </div>

              {notifications.length > 0 && (
                <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8]" />
                    <span>Notifications</span>
                  </h2>
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className="flex items-start justify-between gap-3 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-xs"
                    >
                      <div>
                        <p className="font-semibold">{n.title}</p>
                        <p className="text-zinc-600 dark:text-zinc-400">{n.message}</p>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(n.id)}
                          className="text-[#0B7FA3] dark:text-[#44C4E8] font-semibold shrink-0"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {(mode === 'account' || mode === 'orders') && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Package className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8]" />
                <span>Order History</span>
              </h2>
              {actionFeedback && (
                <p
                  className={`text-xs font-semibold ${
                    actionFeedback.type === 'success'
                      ? 'text-[#468619] dark:text-[#9FD35B]'
                      : 'text-rose-600'
                  }`}
                >
                  {actionFeedback.text}
                </p>
              )}
              {myOrders.length === 0 ? (
                <div className="p-8 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    No orders placed under this account yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/shop')}
                    className="px-4 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold"
                  >
                    Start Shopping
                  </button>
                </div>
              ) : (
                myOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-mono font-bold text-sm">
                          {ord.orderNumber}
                        </span>
                        <span className="ml-2 text-xs text-zinc-500">
                          {new Date(ord.createdAt).toLocaleDateString()} · {ord.areaName}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-semibold uppercase text-[#0B7FA3] dark:text-[#44C4E8]">
                          {ord.status.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono font-bold tabular-nums text-sm">
                          {formatPkr(ord.finalTotalPaisa)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/track/${ord.orderNumber}`)}
                        className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-medium"
                      >
                        Track Status
                      </button>
                      <button
                        type="button"
                        onClick={() => setInvoiceOrder(ord)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Invoice</span>
                      </button>
                      {ord.status === 'delivered' && !ord.returnRequested && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCustomerAction(ord.orderNumber, 'request_return')
                          }
                          className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
                        >
                          Request Return / Refund
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}

              {invoiceOrder && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Invoice for ${invoiceOrder.orderNumber}`}
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
                >
                  <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl print:max-h-none print:overflow-visible">
                    <OrderInvoice order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'addresses' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const z = zones.find((zn) => zn.id === addrAreaId) || zones[0];
                  await saveAddress({
                    id: `addr_${Date.now()}`,
                    label: addrLabel,
                    recipientName: addrRecipient || sessionUser.name,
                    whatsapp: addrWhatsapp || sessionUser.whatsapp || '',
                    city: 'Haroonabad',
                    areaId: z.id,
                    areaName: z.areaName,
                    fullAddress: addrFull,
                    isDefault: addresses.length === 0,
                  });
                  setAddrFull('');
                }}
                className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4"
              >
                <h2 className="sm:col-span-2 text-base font-bold flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8]" />
                  <span>Add Haroonabad Delivery Address</span>
                </h2>
                <input
                  required
                  value={addrLabel}
                  onChange={(e) => setAddrLabel(e.target.value)}
                  placeholder="Label (Home / Office)"
                  className="h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                />
                <input
                  required
                  value={addrWhatsapp}
                  onChange={(e) => setAddrWhatsapp(e.target.value)}
                  placeholder="WhatsApp (03XX-XXXXXXX)"
                  className="h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                />
                <select
                  value={addrAreaId}
                  onChange={(e) => setAddrAreaId(e.target.value)}
                  className="h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.areaName}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={addrFull}
                  onChange={(e) => setAddrFull(e.target.value)}
                  placeholder="Full House / Street Address"
                  className="h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 h-10 rounded-lg sm-brand-gradient text-white text-sm font-semibold"
                >
                  Save Address
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {addresses.map((a) => (
                  <div
                    key={a.id}
                    className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3"
                  >
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                        {a.label} · {a.areaName}
                      </p>
                      <p className="text-zinc-600 dark:text-zinc-400">{a.fullAddress}</p>
                      <p className="text-zinc-500">WhatsApp: {a.whatsapp}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteAddress(a.id)}
                      aria-label={`Delete ${a.label}`}
                      className="p-1.5 text-zinc-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'profile' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingProfile(true);
                  setProfileNotice(null);
                  const res = await updateCustomerProfile({
                    name: profileName.trim(),
                    whatsapp: profileWhatsapp.trim(),
                    preferredAreaId: profileAreaId,
                  });
                  setSavingProfile(false);
                  if (res.ok) {
                    setProfileNotice({ type: 'success', text: 'Profile details updated.' });
                  } else {
                    setProfileNotice({
                      type: 'error',
                      text: res.error || 'Failed to update profile.',
                    });
                  }
                }}
                className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-100 dark:border-zinc-800">
                  <div>
                    <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                      My Profile
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {sessionUser.isFirebaseUser ? 'Google Verified Account' : 'Registered Customer'} · {sessionUser.email}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="profile-name" className="block text-xs font-semibold mb-1">
                      Full Name
                    </label>
                    <input
                      id="profile-name"
                      required
                      minLength={2}
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-whatsapp" className="block text-xs font-semibold mb-1">
                      WhatsApp Number
                    </label>
                    <input
                      id="profile-whatsapp"
                      placeholder="03XX-XXXXXXX"
                      value={profileWhatsapp}
                      onChange={(e) => setProfileWhatsapp(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-area" className="block text-xs font-semibold mb-1">
                      Preferred Haroonabad Area
                    </label>
                    <select
                      id="profile-area"
                      value={profileAreaId}
                      onChange={(e) => setProfileAreaId(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm"
                    >
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.areaName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {profileNotice && (
                  <p
                    className={`text-xs font-medium ${
                      profileNotice.type === 'success'
                        ? 'text-[#468619] dark:text-[#9FD35B]'
                        : 'text-rose-600'
                    }`}
                  >
                    {profileNotice.text}
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingProfile || !authToken}
                    className="h-9 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 disabled:opacity-50 text-xs font-semibold"
                  >
                    {savingProfile ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>
              </form>

              <LoyaltyModule onNavigate={onNavigate} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
