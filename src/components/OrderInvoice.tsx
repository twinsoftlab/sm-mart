import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatPkr } from '../lib/commerce';
import { buildOrderInvoiceData, printOrderInvoice } from '../lib/invoice';
import { Order, SM_MART_INFO } from '../lib/types';
import { SM_MART_LOGO_SRC } from './BrandLogo';

interface OrderInvoiceProps {
  order: Order;
  onClose?: () => void;
  showPrintButton?: boolean;
  adminControls?: React.ReactNode;
  className?: string;
}

export function OrderInvoice({
  order,
  onClose,
  showPrintButton = true,
  adminControls,
  className = '',
}: OrderInvoiceProps) {
  const vm = React.useMemo(() => buildOrderInvoiceData(order), [order]);

  return (
    <div
      id="printable-order-invoice"
      data-testid="smmart-branded-invoice"
      className={`bg-white text-zinc-900 rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden ${className}`}
    >
      {/* Top Action Toolbar (Hidden on Print) */}
      {(showPrintButton || onClose) && (
        <div className="no-print px-4 sm:px-6 py-3 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0">
            <span className="font-bold text-[#168A4A] uppercase tracking-wider whitespace-nowrap">
              SM MART Invoice
            </span>
            <span className="font-mono font-semibold text-zinc-700 whitespace-nowrap">
              {vm.invoiceNumber}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {showPrintButton && (
              <button
                type="button"
                onClick={printOrderInvoice}
                data-testid="print-invoice-btn"
                className="h-9 px-4 rounded-lg bg-[#168A4A] hover:bg-[#11703B] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                aria-label="Close invoice modal"
                onClick={onClose}
                className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Branded Invoice Sheet (Always crisp white paper + dark ink for screen & PDF print) */}
      <div className="p-6 sm:p-8 space-y-6 text-xs sm:text-[13px] text-zinc-800 bg-white">
        {/* Header: Official SM MART Logo (Left) + Store Info (Right) */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
          <div className="flex items-center gap-3.5">
            <div className="w-20 h-20 rounded-2xl bg-[#0B0B0D] border-2 border-[#168A4A]/30 p-1.5 shadow-sm shrink-0 flex items-center justify-center overflow-hidden">
              <img
                src={SM_MART_LOGO_SRC}
                alt="SM MART Official Logo"
                data-testid="invoice-brand-logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div>
              <p className="font-display text-xl font-extrabold tracking-tight leading-none">
                <span className="text-[#0B7FA3]">SM</span>{' '}
                <span className="text-[#168A4A]">MART</span>
              </p>
              <p className="mt-1 text-[11px] font-semibold text-zinc-600">
                Horizon Mall · Quality Is Our Aim
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">{SM_MART_INFO.tagline}</p>
            </div>
          </div>

          <div className="sm:text-right space-y-0.5 text-xs text-zinc-600">
            <p className="text-sm font-bold text-zinc-900">SM MART · Horizon Mall</p>
            <p>Quaid-e-Azam Road</p>
            <p>Haroonabad, Punjab, Pakistan</p>
            <p className="font-mono text-zinc-700">WhatsApp: {SM_MART_INFO.whatsappDisplay}</p>
            <p className="text-zinc-500">ranamuhammadhamid8@gmail.com</p>
          </div>
        </div>

        {/* Centered INVOICE Title Rule */}
        <div className="flex items-center gap-4 pt-1">
          <div className="flex-1 border-t border-zinc-200" />
          <h2 className="text-lg sm:text-xl font-display font-bold tracking-[0.22em] text-zinc-800 uppercase">
            INVOICE
          </h2>
          <div className="flex-1 border-t border-zinc-200" />
        </div>

        {/* Bill To / Ship To (Left) & Invoice# / Status (Right) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
          <div className="sm:col-span-7 space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Bill To
              </p>
              <p className="mt-1 text-sm font-bold text-zinc-900">{vm.billTo.name}</p>
              <p className="font-mono text-zinc-700">WhatsApp: {vm.billTo.whatsapp}</p>
              {vm.billTo.email && <p className="text-zinc-600">{vm.billTo.email}</p>}
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Ship To (Haroonabad Delivery)
              </p>
              <p className="mt-1 font-semibold text-zinc-800">{vm.shipTo.areaLine}</p>
              <p className="text-zinc-600 leading-relaxed">{vm.shipTo.fullAddress}</p>
            </div>
          </div>

          <div className="sm:col-span-5 sm:text-right space-y-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Invoice#
              </p>
              <p className="text-base font-bold font-mono text-zinc-900">
                {vm.invoiceNumber}
              </p>
            </div>

            <div className="flex flex-wrap sm:justify-end gap-1.5">
              <span
                className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-semibold ${vm.statusToneClass}`}
              >
                {vm.statusLabel}
              </span>
              <span className="inline-block px-2.5 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[11px] font-semibold">
                {vm.orderSourceLabel}
              </span>
            </div>

            {vm.invoiceTimeFormatted && (
              <p className="text-[11px] text-zinc-500 font-mono">
                Issued: {vm.invoiceDateFormatted} · {vm.invoiceTimeFormatted}
              </p>
            )}
          </div>
        </div>

        {/* Emerald Metadata Strip (Invoice Date | Terms | Delivery Slot | Rider) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 rounded-lg border border-zinc-200 overflow-hidden bg-white">
          <div className="flex flex-col border-r border-b sm:border-b-0 border-zinc-200">
            <div className="bg-[#168A4A] text-white text-[11px] font-bold uppercase tracking-wider px-3.5 py-2 border-r border-white/20">
              Invoice Date
            </div>
            <div className="px-3.5 py-2.5 text-xs text-zinc-800 font-mono font-medium flex-1">
              {vm.invoiceDateFormatted}
            </div>
          </div>

          <div className="flex flex-col border-b sm:border-b-0 sm:border-r border-zinc-200">
            <div className="bg-[#168A4A] text-white text-[11px] font-bold uppercase tracking-wider px-3.5 py-2 sm:border-r border-white/20">
              Payment Terms
            </div>
            <div className="px-3.5 py-2.5 text-xs text-zinc-800 flex-1">
              <p className="font-semibold text-zinc-900">{vm.paymentMethodLabel}</p>
              <p className="text-[11px] text-zinc-500">{vm.paymentStatusLabel}</p>
            </div>
          </div>

          <div className="flex flex-col border-r border-zinc-200">
            <div className="bg-[#168A4A] text-white text-[11px] font-bold uppercase tracking-wider px-3.5 py-2 border-r border-white/20">
              Delivery Schedule
            </div>
            <div className="px-3.5 py-2.5 text-xs text-zinc-800 flex-1">
              {vm.deliveryScheduleLabel}
            </div>
          </div>

          <div className="flex flex-col">
            <div className="bg-[#168A4A] text-white text-[11px] font-bold uppercase tracking-wider px-3.5 py-2">
              Assigned Rider
            </div>
            <div className="px-3.5 py-2.5 text-xs text-zinc-800 font-medium flex-1">
              {vm.riderLabel}
            </div>
          </div>
        </div>

        {/* Emerald Itemized Products Table */}
        <div className="rounded-lg border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#168A4A] text-white text-[11px] font-bold uppercase tracking-wider">
                <th className="py-2.5 px-3 w-10 border-r border-white/20">#</th>
                <th className="py-2.5 px-3.5 border-r border-white/20">Item &amp; Description</th>
                <th className="py-2.5 px-3 text-right border-r border-white/20 whitespace-nowrap">
                  Qty
                </th>
                <th className="py-2.5 px-3 text-right border-r border-white/20 whitespace-nowrap">
                  Rate
                </th>
                <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-xs">
              {vm.lineItems.map((line) => (
                <tr key={line.id} className={line.unavailable ? 'opacity-55' : ''}>
                  <td className="py-3 px-3 align-top font-mono text-zinc-500 border-r border-zinc-100">
                    {line.index}
                  </td>
                  <td className="py-3 px-3.5 align-top border-r border-zinc-100">
                    <p className="font-semibold text-zinc-900">{line.title}</p>
                    {line.subtitle && (
                      <p className="mt-0.5 text-[11px] text-zinc-500">{line.subtitle}</p>
                    )}
                  </td>
                  <td className="py-3 px-3 align-top text-right border-r border-zinc-100 whitespace-nowrap">
                    <p className="font-mono font-semibold text-zinc-900 tabular-nums">
                      {line.qtyDisplay}
                    </p>
                    <p className="text-[11px] text-zinc-500">{line.unitLabel}</p>
                  </td>
                  <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-zinc-700 border-r border-zinc-100 whitespace-nowrap">
                    {formatPkr(line.unitRatePaisa)}
                  </td>
                  <td className="py-3 px-3.5 align-top text-right font-mono tabular-nums font-bold text-zinc-900 whitespace-nowrap">
                    {formatPkr(line.lineAmountPaisa)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer Split: Notes (Left) + Totals & Balance Due Box (Right) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
          <div className="sm:col-span-6 space-y-2 pt-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Notes
            </p>
            <p className="text-xs text-zinc-700">
              Thanks for shopping at SM MART Haroonabad. Quality Is Our Aim.
            </p>
            {vm.shipTo.instructions && (
              <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200 text-xs text-zinc-700">
                <span className="font-semibold">Delivery Note: </span>
                {vm.shipTo.instructions}
              </div>
            )}
          </div>

          <div className="sm:col-span-6">
            <div className="rounded-lg border border-zinc-200 overflow-hidden bg-zinc-50/70">
              <div className="px-4 py-2.5 flex justify-between text-xs text-zinc-700">
                <span>Sub Total</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatPkr(vm.subtotalPaisa)}
                </span>
              </div>

              {vm.discountPaisa > 0 && (
                <div className="px-4 py-2 border-t border-zinc-200/70 flex justify-between text-xs text-[#168A4A]">
                  <span>
                    Discount{vm.couponCode ? ` (${vm.couponCode})` : ''}
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    -{formatPkr(vm.discountPaisa)}
                  </span>
                </div>
              )}

              <div className="px-4 py-2 border-t border-zinc-200/70 flex justify-between text-xs text-zinc-700">
                <span>Delivery Fee</span>
                <span className="font-mono font-semibold tabular-nums">
                  {!vm.deliveryFeeConfirmed
                    ? 'Pending Confirm'
                    : vm.deliveryFeePaisa === 0
                      ? 'FREE'
                      : formatPkr(vm.deliveryFeePaisa)}
                </span>
              </div>

              <div className="px-4 py-2.5 border-t border-zinc-200 flex justify-between text-sm font-bold text-zinc-900 bg-white">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatPkr(vm.totalPaisa)}</span>
              </div>

              {vm.paidAmountPaisa > 0 && (
                <div className="px-4 py-2 border-t border-zinc-200/70 flex justify-between text-xs text-[#168A4A]">
                  <span>Amount Paid ({vm.paymentStatusLabel})</span>
                  <span className="font-mono font-semibold tabular-nums">
                    -{formatPkr(vm.paidAmountPaisa)}
                  </span>
                </div>
              )}

              <div className="px-4 py-3 border-t border-[#168A4A]/25 bg-[#E6F4EC] flex justify-between items-center text-sm font-extrabold text-[#0E5D31]">
                <span>Balance Due</span>
                <span className="font-mono tabular-nums text-base">
                  {formatPkr(vm.balanceDuePaisa)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Terms & Delivery Policy */}
        <div className="pt-4 border-t border-zinc-200 space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-700">
            Terms &amp; Conditions
          </p>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Orders are fulfilled fresh from SM MART (Horizon Mall), Quaid-e-Azam Road, Haroonabad.
            Weight-based grocery items reflect actual packing scale weight. For bank transfers or
            support, please contact WhatsApp {SM_MART_INFO.whatsappDisplay} (WhatsApp only).
          </p>
        </div>

        {/* Optional Admin Actions Bar (Hidden on Print) */}
        {adminControls && (
          <div className="no-print pt-4 border-t border-zinc-200">{adminControls}</div>
        )}
      </div>
    </div>
  );
}
