import React from 'react';
import { ArrowRight, CheckCircle2, MessageCircle, Sparkles, X } from 'lucide-react';
import { buildWhatsAppUrl } from '../lib/commerce';
import {
  sanitizePromoImageUrl,
  sanitizePromoTarget,
  shouldShowPromoModal,
} from '../lib/promoModal';
import { useSmMartStore } from '../lib/storeSync';
import { SM_MART_INFO } from '../lib/types';

interface PromoEventModalProps {
  onNavigate: (path: string) => void;
}

export function PromoEventModal({ onNavigate }: PromoEventModalProps) {
  const {
    loading,
    promoAnnouncement,
    promoModalDismissed,
    dismissPromoModal,
  } = useSmMartStore();

  const [readyToShow, setReadyToShow] = React.useState(false);
  const canShow = !loading && shouldShowPromoModal(promoAnnouncement, promoModalDismissed);

  React.useEffect(() => {
    if (!canShow || readyToShow) return;
    let interacted = false;
    let dwellElapsed = false;

    const tryOpen = () => {
      if (interacted && dwellElapsed) {
        setReadyToShow(true);
      }
    };

    const onInteract = () => {
      interacted = true;
      tryOpen();
    };

    const timer = window.setTimeout(() => {
      dwellElapsed = true;
      tryOpen();
    }, 10_000);

    window.addEventListener('scroll', onInteract, { passive: true, once: true });
    window.addEventListener('pointerdown', onInteract, { passive: true, once: true });
    window.addEventListener('keydown', onInteract, { once: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onInteract);
      window.removeEventListener('pointerdown', onInteract);
      window.removeEventListener('keydown', onInteract);
    };
  }, [canShow, readyToShow]);

  const visible = canShow && readyToShow;

  React.useEffect(() => {
    if (!visible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismissPromoModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, dismissPromoModal]);

  if (!visible) return null;

  const safeTarget = sanitizePromoTarget(promoAnnouncement.ctaTarget);
  const safeImage = sanitizePromoImageUrl(promoAnnouncement.imageUrl);
  const isExternalWhatsApp = safeTarget.startsWith('https://wa.me/');

  const handlePrimaryAction = () => {
    dismissPromoModal();
    if (!isExternalWhatsApp) {
      onNavigate(safeTarget);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="promo-modal-title"
      data-testid="promo-event-modal"
      onClick={dismissPromoModal}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/65 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl"
      >
        <div className="relative sm-brand-gradient px-6 pt-5 pb-6 text-white">
          <button
            type="button"
            onClick={dismissPromoModal}
            aria-label="Close seasonal announcement"
            data-testid="promo-modal-close"
            className="absolute top-4 right-4 w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-cyan-50 pr-10">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{promoAnnouncement.badgeText}</span>
          </div>

          <h2
            id="promo-modal-title"
            className="mt-2 font-display text-2xl sm:text-[26px] font-extrabold tracking-tight leading-tight text-white pr-8"
          >
            {promoAnnouncement.title}
          </h2>
        </div>

        <div className="p-6 space-y-4">
          {safeImage && (
            <div className="relative h-36 sm:h-40 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950">
              <img
                src={safeImage}
                alt={promoAnnouncement.title}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {promoAnnouncement.description && (
            <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {promoAnnouncement.description}
            </p>
          )}

          {promoAnnouncement.highlights.length > 0 && (
            <ul className="space-y-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3.5">
              {promoAnnouncement.highlights.map((item, idx) => (
                <li
                  key={`${idx}-${item}`}
                  className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-800 dark:text-zinc-200"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#468619] dark:text-[#9FD35B] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
            {isExternalWhatsApp ? (
              <a
                href={safeTarget}
                target="_blank"
                rel="noopener noreferrer"
                onClick={dismissPromoModal}
                data-testid="promo-modal-cta"
                className="w-full sm:w-auto sm:flex-1 h-11 shrink-0 px-4 rounded-xl sm-brand-gradient hover:brightness-95 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all"
              >
                <span>{promoAnnouncement.ctaLabel || 'Browse Seasonal Offers'}</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            ) : (
              <button
                type="button"
                onClick={handlePrimaryAction}
                data-testid="promo-modal-cta"
                className="w-full sm:w-auto sm:flex-1 h-11 shrink-0 px-4 rounded-xl sm-brand-gradient hover:brightness-95 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all"
              >
                <span>{promoAnnouncement.ctaLabel || 'Browse Seasonal Offers'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            <a
              href={buildWhatsAppUrl('general')}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto h-11 shrink-0 px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8]" />
              <span>WhatsApp {SM_MART_INFO.whatsappDisplay}</span>
            </a>
          </div>

          <div className="flex items-center justify-between pt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span>SM MART · Quaid-e-Azam Road, Haroonabad</span>
            <button
              type="button"
              onClick={dismissPromoModal}
              className="font-semibold text-zinc-600 dark:text-zinc-300 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
