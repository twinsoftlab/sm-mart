import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  PackageCheck,
  RotateCcw,
  Search,
  Truck,
} from 'lucide-react';
import { buildWhatsAppUrl, formatPkr } from '../lib/commerce';
import { useSmMartStore } from '../lib/storeSync';
import {
  DELIVERY_TRACKING_STAGES,
  getOrderTrackingStage,
  isValidOrderNumberFormat,
  normalizeOrderNumberInput,
  PublicOrderTracking,
} from '../lib/tracking';
import { SM_MART_INFO } from '../lib/types';

interface OrderTrackerSectionProps {
  onNavigate: (path: string) => void;
}

const PAYMENT_STATUS_LABELS: Record<PublicOrderTracking['paymentStatus'], string> = {
  pending: 'Pay on Delivery / Pending',
  awaiting_whatsapp_confirmation: 'Awaiting WhatsApp Transfer Check',
  paid: 'Paid',
  cod_collected: 'Cash Collected',
  failed: 'Payment Failed',
  refunded: 'Refunded',
};

export function OrderTrackerSection({ onNavigate }: OrderTrackerSectionProps) {
  const { orders } = useSmMartStore();
  const [orderInput, setOrderInput] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [tracking, setTracking] = React.useState<PublicOrderTracking | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const performLookup = React.useCallback(async (rawOrderNumber: string) => {
    const normalized = normalizeOrderNumberInput(rawOrderNumber);
    if (!normalized) {
      setError('Please enter your SM MART Order ID (e.g. SMM-2026-000001).');
      setTracking(null);
      return;
    }
    setOrderInput(normalized);
    if (!isValidOrderNumberFormat(normalized)) {
      setError('Order IDs follow the format SMM-2026-000001.');
      setTracking(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/track/${encodeURIComponent(normalized)}`);
      const data = await res.json();
      if (!res.ok || !data.tracking) {
        setTracking(null);
        setError(
          data.error ||
            `Order ${normalized} was not found. Please check your confirmation or contact SM MART on WhatsApp.`
        );
      } else {
        setTracking(data.tracking as PublicOrderTracking);
      }
    } catch {
      setTracking(null);
      setError('Unable to check order status right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(orderInput);
  };

  const handleReset = () => {
    setOrderInput('');
    setTracking(null);
    setError(null);
  };

  const stageInfo = tracking ? getOrderTrackingStage(tracking.status) : null;
  const recentOrderNumber = orders[0]?.orderNumber;

  return (
    <section
      aria-labelledby="instant-track-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 scroll-mt-20"
    >
      <div className="rounded-2xl bg-gradient-to-r from-[#F3FAFC] via-white to-[#F4FAEC] dark:from-zinc-900 dark:via-zinc-900 dark:to-[#0C262E] border border-cyan-200/80 dark:border-zinc-800 p-5 sm:p-7 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-3.5 max-w-xl">
            <div className="w-11 h-11 rounded-xl sm-brand-gradient text-white flex items-center justify-center shrink-0 shadow-xs">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="instant-track-heading"
                className="text-lg sm:text-xl font-bold text-[#083344] dark:text-zinc-50"
              >
                Track Your Delivery Instantly
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
                Enter your SM MART Order ID to check live Haroonabad picking, packing, and rider dispatch status — no login required.
              </p>
            </div>
          </div>

          <div className="flex-1 lg:max-w-lg space-y-2">
            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <label htmlFor="home-track-order-input" className="sr-only">
                Order ID
              </label>
              <input
                id="home-track-order-input"
                type="text"
                value={orderInput}
                onChange={(e) => setOrderInput(e.target.value)}
                placeholder="Enter Order ID (e.g. SMM-2026-000001)"
                autoComplete="off"
                className="w-full sm:flex-1 h-11 shrink-0 px-4 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 font-mono text-sm uppercase text-zinc-900 dark:text-zinc-100 placeholder:normal-case placeholder:font-sans placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#0B7FA3]"
              />
              <button
                type="submit"
                disabled={loading}
                className="h-11 px-5 rounded-lg sm-brand-gradient disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all shadow-xs"
              >
                <Search className="w-4 h-4" />
                <span>{loading ? 'Checking...' : 'Track Status'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span>Format: SMM-2026-000001</span>
              {recentOrderNumber && (
                <button
                  type="button"
                  onClick={() => void performLookup(recentOrderNumber)}
                  className="font-mono font-semibold text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
                >
                  Track recent: {recentOrderNumber}
                </button>
              )}
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <a
              href={buildWhatsAppUrl('order', orderInput || undefined)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100/60 dark:hover:bg-rose-950 whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Ask on WhatsApp ({SM_MART_INFO.whatsappDisplay})</span>
            </a>
          </div>
        )}

        {tracking && stageInfo && (
          <div className="mt-5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5">
            {/* Top Header Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-lg sm:text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50">
                    {tracking.orderNumber}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-bold uppercase tracking-wide ${
                      stageInfo.tone === 'success'
                        ? 'bg-lime-100 text-[#3B7314] dark:bg-lime-950/60 dark:text-[#9FD35B]'
                        : stageInfo.tone === 'warning'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : stageInfo.tone === 'danger'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-cyan-100 text-[#086380] dark:bg-cyan-950/60 dark:text-[#44C4E8]'
                    }`}
                  >
                    {stageInfo.label}
                  </span>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
                  {stageInfo.description}
                </p>
              </div>

              <div className="sm:text-right shrink-0">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Order Total</p>
                <p className="text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50">
                  {formatPkr(tracking.finalTotalPaisa)}
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {PAYMENT_STATUS_LABELS[tracking.paymentStatus]}
                </p>
              </div>
            </div>

            {/* 5-Stage Visual Delivery Stepper */}
            {!['cancelled', 'refunded'].includes(tracking.status) && (
              <div aria-label="Delivery progress stages" className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  {DELIVERY_TRACKING_STAGES.map((stage, idx) => {
                    const completed = idx < stageInfo.stepIndex || tracking.status === 'delivered';
                    const current = idx === stageInfo.stepIndex && tracking.status !== 'delivered';
                    return (
                      <div
                        key={stage.key}
                        className={`p-3 rounded-lg border text-xs transition-colors ${
                          completed
                            ? 'bg-[#F1F9E8] dark:bg-lime-950/25 border-[#8BC540]/60 dark:border-lime-800 text-[#346412] dark:text-[#A8DE64]'
                            : current
                              ? 'bg-[#EDF8FC] dark:bg-cyan-950/35 border-[#0B7FA3] dark:border-[#44C4E8] text-[#084A60] dark:text-[#68D6F2]'
                              : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono text-[11px] font-semibold">
                            0{idx + 1}
                          </span>
                          {completed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : current ? (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <PackageCheck className="w-3.5 h-3.5 opacity-50 shrink-0" />
                          )}
                        </div>
                        <p className="mt-1.5 font-semibold leading-snug">{stage.label}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Metadata Strip + Latest Updates */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-xs">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-zinc-500 dark:text-zinc-400">Haroonabad Zone</p>
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {tracking.areaName}, {tracking.city}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#468619] dark:text-[#9FD35B] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-zinc-500 dark:text-zinc-400">Scheduled Delivery</p>
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {tracking.deliveryDate} · {tracking.deliverySlotLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <PackageCheck className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-zinc-500 dark:text-zinc-400">Grocery Basket</p>
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {tracking.itemCount} {tracking.itemCount === 1 ? 'item' : 'items'}
                      {tracking.riderName ? ` · Rider: ${tracking.riderName}` : ''}
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Recent Updates
                </p>
                <ol className="space-y-2.5">
                  {tracking.statusHistory
                    .slice()
                    .reverse()
                    .slice(0, 3)
                    .map((ev, index) => (
                      <li key={`${ev.timestamp}-${index}`} className="flex items-start gap-2.5 text-xs">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0B7FA3] dark:text-[#44C4E8] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="font-semibold capitalize text-zinc-900 dark:text-zinc-100">
                            {ev.status.replace(/_/g, ' ')}
                          </span>
                          <span className="text-zinc-400 mx-1.5">·</span>
                          <span className="text-zinc-600 dark:text-zinc-400">{ev.note}</span>
                          <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                            {new Date(ev.timestamp).toLocaleString()}
                          </p>
                        </div>
                      </li>
                    ))}
                </ol>
              </div>
            </div>

            {/* Footer Action Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate(`/track/${tracking.orderNumber}`)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold transition-all"
                >
                  <span>Full Order Timeline</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <a
                  href={buildWhatsAppUrl('order', tracking.orderNumber)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#468619]/40 bg-[#F1F9E8] dark:bg-lime-950/30 text-[#3B7314] dark:text-[#9FD35B] text-xs font-semibold hover:border-[#468619] transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp Support ({SM_MART_INFO.whatsappDisplay})</span>
                </a>
              </div>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Track another order</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
