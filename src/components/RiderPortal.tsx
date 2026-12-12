import React from 'react';
import {
  CheckCircle2,
  MapPin,
  MessageCircle,
  Package,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import { formatPkr } from '../lib/commerce';
import { getOrderStatusBadgeInfo } from '../lib/orderWorkflow';
import { useSmMartStore } from '../lib/storeSync';
import { Order } from '../lib/types';
import { BrandLogo } from './BrandLogo';

export function RiderPortal({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { sessionUser, authToken, setSessionAuth, refreshAdminData, orders, riders } =
    useSmMartStore();
  const [passcode, setPasscode] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [selectedRiderFilter, setSelectedRiderFilter] = React.useState<string>('all');
  const [codInputs, setCodInputs] = React.useState<Record<string, string>>({});
  const [failReasons, setFailReasons] = React.useState<Record<string, string>>({});
  const [notice, setNotice] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const isStaff = Boolean(authToken && sessionUser && sessionUser.role !== 'customer');

  React.useEffect(() => {
    if (!isStaff) return;
    void refreshAdminData();
    const timer = window.setInterval(() => {
      void refreshAdminData();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [isStaff, refreshAdminData]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAdminData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleRiderLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode,
          role: 'rider',
          ...(email.trim() ? { email: email.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || 'Rider login failed.');
      } else {
        setSessionAuth(data.token, { ...data.user, isFirebaseUser: false });
        setPasscode('');
        setEmail('');
      }
    } catch {
      setAuthError('Network error while signing in to Rider Portal. Please retry.');
    }
  };

  const updateOrderStatus = async (order: Order, payload: Record<string, unknown>) => {
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice(`Order ${order.orderNumber} updated.`);
        await refreshAdminData();
      } else {
        setNotice(data.error || 'Failed to update delivery status.');
      }
    } catch {
      setNotice('Network error while updating delivery status. Please retry.');
    }
  };

  if (!isStaff) {
    return (
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md p-6 sm:p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <BrandLogo variant="badge" size="md" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0B7FA3] dark:text-[#44C4E8]">
                Private Operations Access
              </p>
              <h1 className="text-lg font-bold">Haroonabad Rider Delivery Portal</h1>
              <p className="text-xs text-zinc-500">
                Sign in with your store staff passcode to manage Haroonabad deliveries &amp; COD.
              </p>
            </div>
          </div>

          <form onSubmit={handleRiderLogin} className="space-y-3 text-sm">
            <div>
              <label htmlFor="rider-login-email" className="block text-xs font-semibold mb-1">
                Rider Email (Optional)
              </label>
              <input
                id="rider-login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Optional personal rider email"
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
              />
            </div>
            <div>
              <label htmlFor="rider-login-passcode" className="block text-xs font-semibold mb-1">
                Staff / Rider Passcode *
              </label>
              <input
                id="rider-login-passcode"
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Staff / Rider Passcode"
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
              />
            </div>
            {authError && <p className="text-xs text-rose-600">{authError}</p>}
            <button
              type="submit"
              className="w-full h-10 rounded-lg sm-brand-gradient text-white font-semibold text-sm transition-all"
            >
              Sign In as Haroonabad Rider
            </button>
          </form>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="w-full text-center text-xs text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
            >
              First time setting up? Claim Admin Passcode in Admin Portal
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="w-full text-center text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
            >
              Return to SM MART Storefront
            </button>
          </div>
        </div>
      </div>
    );
  }

  const priorityOrder: Record<string, number> = {
    out_for_delivery: 1,
    ready_for_delivery: 2,
    packed: 3,
    delivered: 4,
  };

  const baseQueue = orders
    .filter((o) =>
      ['ready_for_delivery', 'out_for_delivery', 'packed', 'delivered'].includes(o.status)
    )
    .sort((a, b) => {
      const pDiff = (priorityOrder[a.status] || 9) - (priorityOrder[b.status] || 9);
      if (pDiff !== 0) return pDiff;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  const dispatchOrders =
    selectedRiderFilter === 'all'
      ? baseQueue
      : baseQueue.filter((o) => o.riderId === selectedRiderFilter);

  const pendingDispatchCount = dispatchOrders.filter(
    (o) => o.status === 'packed' || o.status === 'ready_for_delivery'
  ).length;
  const outForDeliveryCount = dispatchOrders.filter(
    (o) => o.status === 'out_for_delivery'
  ).length;
  const deliveredCount = dispatchOrders.filter((o) => o.status === 'delivered').length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Truck className="w-6 h-6 text-[#0B7FA3] dark:text-[#44C4E8]" />
            <span>Haroonabad Delivery Queue</span>
          </h1>
          <p className="text-xs text-zinc-500">
            Live sync with Admin Orders — view assigned dispatches, deliver items, and record COD cash.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter queue by rider"
            value={selectedRiderFilter}
            onChange={(e) => setSelectedRiderFilter(e.target.value)}
            className="h-9 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
          >
            <option value="all">All Riders ({baseQueue.length})</option>
            {riders.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="h-9 px-3.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
          >
            Admin Dashboard
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="h-9 px-3.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
          >
            View Storefront
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Ready / Packed Dispatch</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600">
            {pendingDispatchCount}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Out for Delivery</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B7FA3] dark:text-[#44C4E8]">
            {outForDeliveryCount}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Delivered</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#468619] dark:text-[#9FD35B]">
            {deliveredCount}
          </p>
        </div>
      </div>

      {notice && (
        <p className="p-3 rounded-lg bg-cyan-50 dark:bg-cyan-950/40 text-xs text-[#086380] dark:text-[#44C4E8] font-semibold">
          {notice}
        </p>
      )}

      {dispatchOrders.length === 0 ? (
        <div className="p-10 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center text-sm text-zinc-500">
          No orders are currently packed or out for Haroonabad delivery. Assign a rider or pack an order in Admin Orders to see it here immediately.
        </div>
      ) : (
        <div className="space-y-4">
          {dispatchOrders.map((ord) => {
            const cleanWa = ord.whatsapp.replace(/[^0-9]/g, '');
            const waIntl = cleanWa.startsWith('0') ? `92${cleanWa.slice(1)}` : cleanWa;
            const defaultCodRs = String(Math.round(ord.finalTotalPaisa / 100));
            const badge = getOrderStatusBadgeInfo(ord.status);

            return (
              <div
                key={ord.id}
                data-testid={`rider-order-${ord.orderNumber}`}
                className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono font-bold text-base text-[#0B7FA3] dark:text-[#44C4E8]">
                        {ord.orderNumber}
                      </p>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${badge.toneClass}`}>
                        {badge.label}
                      </span>
                      {ord.riderName && (
                        <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold">
                          Rider: {ord.riderName}
                        </span>
                      )}
                      {ord.orderSource === 'whatsapp' && (
                        <span className="px-2 py-0.5 rounded bg-lime-100 dark:bg-lime-950/60 text-[#3B7314] dark:text-[#9FD35B] text-[11px] font-semibold">
                          WhatsApp Order
                        </span>
                      )}
                    </div>
                    <p className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                      {ord.customerName} · <span className="font-mono">{ord.whatsapp}</span>
                    </p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {ord.areaName}, {ord.city} — {ord.fullAddress}
                      </span>
                    </p>
                    {ord.deliveryInstructions && (
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        Note: {ord.deliveryInstructions}
                      </p>
                    )}
                  </div>

                  <div className="w-full sm:w-auto text-left sm:text-right pt-2 sm:pt-0 border-t sm:border-t-0 border-zinc-100 dark:border-zinc-800">
                    <p className="text-lg font-bold font-mono tabular-nums">
                      {formatPkr(ord.finalTotalPaisa)}
                    </p>
                    <p className="text-[11px] uppercase font-mono text-zinc-500">
                      {ord.paymentMethod.replace(/_/g, ' ')} · {ord.paymentStatus.replace(/_/g, ' ')}
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Slot: {ord.deliverySlotLabel}
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs">
                  <p className="font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5 mb-1.5">
                    <Package className="w-3.5 h-3.5 text-[#0B7FA3] dark:text-[#44C4E8]" />
                    <span>Items to Deliver ({ord.items.length})</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {ord.items.map((item) => (
                      <div key={item.id} className="flex justify-between gap-2 text-zinc-600 dark:text-zinc-400">
                        <span>
                          {item.substituteProductName || item.productName} ({item.variantLabel}) ×{' '}
                          {item.orderedQuantity}
                        </span>
                        <span className="font-mono">{formatPkr(item.finalLineTotalPaisa)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs">
                  <a
                    href={`https://wa.me/${waIntl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-lg border border-[#468619] text-[#468619] dark:text-[#9FD35B] dark:border-[#9FD35B]/60 font-semibold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Customer ({ord.whatsapp})</span>
                  </a>

                  {ord.status !== 'out_for_delivery' && ord.status !== 'delivered' && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateOrderStatus(ord, {
                          status: 'out_for_delivery',
                          note: 'Rider departed SM MART Quaid-e-Azam Road.',
                        })
                      }
                      className="px-3 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold"
                    >
                      Mark Out for Delivery
                    </button>
                  )}

                  {ord.status !== 'delivered' && (
                    <div className="flex flex-wrap items-center gap-2">
                      {ord.paymentMethod === 'cod' && (
                        <input
                          type="number"
                          aria-label={`COD collected Rs for ${ord.orderNumber}`}
                          placeholder={`COD Rs. ${defaultCodRs}`}
                          value={codInputs[ord.id] ?? defaultCodRs}
                          onChange={(e) =>
                            setCodInputs((prev) => ({ ...prev, [ord.id]: e.target.value }))
                          }
                          className="w-28 h-8 px-2 rounded bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void updateOrderStatus(ord, {
                            status: 'delivered',
                            codCollectedPaisa:
                              ord.paymentMethod === 'cod'
                                ? Math.round(Number(codInputs[ord.id] ?? defaultCodRs) * 100)
                                : undefined,
                            note: 'Delivered in Haroonabad.',
                          })
                        }
                        className="px-3 py-2 rounded-lg sm-brand-gradient text-white font-semibold inline-flex items-center gap-1.5 transition-all"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Delivered</span>
                      </button>
                    </div>
                  )}
                </div>

                {ord.status !== 'delivered' && (
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs">
                    <input
                      value={failReasons[ord.id] || ''}
                      onChange={(e) =>
                        setFailReasons((prev) => ({ ...prev, [ord.id]: e.target.value }))
                      }
                      placeholder="Failed delivery reason (e.g. gate locked, customer unavailable)"
                      className="flex-1 min-w-[200px] h-8 px-2.5 rounded bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void updateOrderStatus(ord, {
                          failedDeliveryReason: failReasons[ord.id] || 'Customer unreachable',
                          note: `Delivery attempt note: ${failReasons[ord.id] || 'Customer unreachable'}`,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Log Attempt</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
