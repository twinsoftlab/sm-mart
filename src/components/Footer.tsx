import React from 'react';
import { Clock, ExternalLink, MapPin, MessageCircle, ShieldCheck, Truck } from 'lucide-react';
import { buildWhatsAppUrl, formatPkr } from '../lib/commerce';
import { useSmMartStore } from '../lib/storeSync';
import { SM_MART_INFO } from '../lib/types';
import { BrandLogo } from './BrandLogo';

export function Footer({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { categories, settings, zones } = useSmMartStore();
  const activeCategories = categories.filter((c) => c.isActive).slice(0, 11);
  const confirmedZones = zones.filter((z) => z.deliveryAvailable && z.rulesConfirmed);

  const openDays = settings.weeklySchedule.filter((d) => d.isOpen && d.openTime && d.closeTime);

  return (
    <footer className="bg-zinc-950 text-zinc-300 border-t border-zinc-800 mt-16 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
        {/* Store Identity & Official Contact */}
        <div className="space-y-4">
          <div className="flex items-center gap-3.5">
            <BrandLogo variant="full" size="sm" />
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                {SM_MART_INFO.name}
              </h2>
              <p className="mt-0.5 text-sm text-[#9FD35B] font-medium">
                {SM_MART_INFO.tagline}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 text-sm text-zinc-400">
            <p className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#44C4E8] shrink-0 mt-0.5" />
              <span>{SM_MART_INFO.address}</span>
            </p>
            <p className="flex items-start gap-2">
              <MessageCircle className="w-4 h-4 text-[#9FD35B] shrink-0 mt-0.5" />
              <span>
                WhatsApp Only:{' '}
                <a
                  href={buildWhatsAppUrl('general')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white font-medium hover:underline"
                >
                  {SM_MART_INFO.whatsappDisplay}
                </a>
                <span className="block text-xs text-zinc-500">
                  Message on WhatsApp only (no voice calls)
                </span>
              </span>
            </p>
            <p className="flex items-center gap-2">
              <ExternalLink className="w-4 h-4 text-[#44C4E8] shrink-0" />
              <a
                href={SM_MART_INFO.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-200 hover:text-[#44C4E8] transition-colors"
              >
                Official SM MART Facebook Page
              </a>
            </p>
          </div>

          <div className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{SM_MART_INFO.footerPaymentNotice}</span>
          </div>
        </div>

        {/* Shopping Categories */}
        <div>
          <h3 className="text-sm font-semibold text-white mb-4">
            Shopping Categories
          </h3>
          <ul className="grid grid-cols-1 gap-2 text-sm">
            {activeCategories.map((cat) => (
              <li key={cat.id}>
                <a
                  href={`/category/${cat.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/category/${cat.slug}`);
                  }}
                  className="text-zinc-400 hover:text-white transition-colors"
                >
                  {cat.name}
                </a>
              </li>
            ))}
          </ul>
        </div>

        {/* Store Timings & Delivery Info (Loaded from Admin Settings) */}
        <div className="space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#44C4E8]" />
              <span>Store Timings</span>
            </h3>
            {settings.temporarilyClosed ? (
              <p className="text-sm text-amber-400">
                Temporarily closed: {settings.closureReason || 'Check WhatsApp for reopening updates.'}
              </p>
            ) : settings.hoursConfigured && openDays.length > 0 ? (
              <ul className="space-y-1 text-xs text-zinc-400">
                {settings.weeklySchedule.map((d) => (
                  <li key={d.day} className="flex justify-between gap-3">
                    <span>{d.label}</span>
                    <span className="tabular-nums font-mono text-zinc-300">
                      {d.isOpen && d.openTime && d.closeTime
                        ? `${d.openTime} – ${d.closeTime}`
                        : 'Closed'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-zinc-400 leading-relaxed">
                Operating hours are managed by the store administrator and not yet published. Message us on WhatsApp ({SM_MART_INFO.whatsappDisplay}) for today&apos;s hours.
              </p>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white mb-2 flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#9FD35B]" />
              <span>Haroonabad Delivery</span>
            </h3>
            {settings.deliveryConfigured && confirmedZones.length > 0 ? (
              <div className="space-y-1.5 text-xs text-zinc-400">
                <p>Serving {confirmedZones.length} Haroonabad areas:</p>
                {confirmedZones.slice(0, 3).map((z) => (
                  <p key={z.id} className="text-zinc-300">
                    {z.areaName}: {z.chargePaisa !== null ? formatPkr(z.chargePaisa) : 'TBD'}
                    {z.freeDeliveryThresholdPaisa !== null &&
                      ` · Free over ${formatPkr(z.freeDeliveryThresholdPaisa)}`}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-400 leading-relaxed">
                Serving Haroonabad, Pakistan. Delivery charges and free-delivery thresholds are pending Admin confirmation — contact us on WhatsApp for live delivery quotes.
              </p>
            )}
          </div>
        </div>

        {/* Policies & Quick Portals */}
        <div className="space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">
              Information &amp; Policies
            </h3>
            <ul className="space-y-2 text-sm">
              {[
                { label: 'About SM MART', path: '/about' },
                { label: 'Contact Us', path: '/contact' },
                { label: 'FAQs', path: '/faq' },
                { label: 'Order Tracking', path: '/track' },
                { label: 'Privacy Policy', path: '/privacy-policy' },
                { label: 'Terms & Conditions', path: '/terms' },
                { label: 'Return & Refund Policy', path: '/refund-policy' },
              ].map((link) => (
                <li key={link.path}>
                  <a
                    href={link.path}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(link.path);
                    }}
                    className="text-zinc-400 hover:text-white transition-colors"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-zinc-900 py-5 px-4 sm:px-6 text-xs text-zinc-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>
            © {new Date().getFullYear()} {SM_MART_INFO.name} · {SM_MART_INFO.address}
          </p>
          <p>WhatsApp Support Only: {SM_MART_INFO.whatsappDisplay}</p>
        </div>
      </div>
    </footer>
  );
}
