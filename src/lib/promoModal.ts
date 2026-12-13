import { PromoAnnouncement } from './types.js';

export const PROMO_TARGET_OPTIONS = [
  { value: '/offers', label: 'Special Offers (/offers)' },
  { value: '/daily-deals', label: 'Daily Deals (/daily-deals)' },
  { value: '/best-sellers', label: 'Best Sellers (/best-sellers)' },
  { value: '/new-arrivals', label: 'New Arrivals (/new-arrivals)' },
  { value: '/shop', label: 'Shop All Groceries (/shop)' },
  { value: '/categories', label: 'All Categories (/categories)' },
  { value: '/track', label: 'Track Order (/track)' },
] as const;

const SAFE_RELATIVE_ROUTE_REGEX = /^\/(?!\/)[a-zA-Z0-9\-_/?=&]*$/;
const SAFE_WHATSAPP_URL_REGEX = /^https:\/\/wa\.me\/923348472472(\?[a-zA-Z0-9\-_.~%&=+]*)?$/;
const SAFE_LOCAL_ASSET_REGEX = /^\/(?!\/)(src|assets)\/[a-zA-Z0-9\-_./]+$/;

export function sanitizePromoTarget(raw: unknown): string {
  if (typeof raw !== 'string') return '/offers';
  const trimmed = raw.trim();
  if (!trimmed) return '/offers';
  if (SAFE_RELATIVE_ROUTE_REGEX.test(trimmed)) return trimmed;
  if (SAFE_WHATSAPP_URL_REGEX.test(trimmed)) return trimmed;
  return '/offers';
}

export function sanitizePromoImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (SAFE_LOCAL_ASSET_REGEX.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function normalizePromoHighlights(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/\r?\n/)
      : [];
  return list
    .map((entry) => (typeof entry === 'string' ? entry.trim().slice(0, 90) : ''))
    .filter(Boolean)
    .slice(0, 4);
}

export function shouldShowPromoModal(
  announcement: PromoAnnouncement | null | undefined,
  dismissedInSession: boolean
): boolean {
  if (!announcement || !announcement.enabled || dismissedInSession) {
    return false;
  }
  return announcement.title.trim().length > 0;
}

export function normalizePromoAnnouncementUpdate(
  current: PromoAnnouncement,
  input: Partial<PromoAnnouncement>,
  nowIso: string = new Date().toISOString()
): PromoAnnouncement {
  const nextTitle =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 90)
      : current.title;
  const nextBadge =
    typeof input.badgeText === 'string' && input.badgeText.trim()
      ? input.badgeText.trim().slice(0, 60)
      : current.badgeText;
  const nextDescription =
    typeof input.description === 'string'
      ? input.description.trim().slice(0, 280)
      : current.description;
  const nextCtaLabel =
    typeof input.ctaLabel === 'string' && input.ctaLabel.trim()
      ? input.ctaLabel.trim().slice(0, 40)
      : current.ctaLabel;
  const nextCtaTarget =
    input.ctaTarget !== undefined
      ? sanitizePromoTarget(input.ctaTarget)
      : sanitizePromoTarget(current.ctaTarget);
  const nextHighlights =
    input.highlights !== undefined
      ? normalizePromoHighlights(input.highlights)
      : current.highlights;
  const nextImageUrl =
    input.imageUrl !== undefined
      ? sanitizePromoImageUrl(input.imageUrl)
      : current.imageUrl;

  return {
    id: current.id || 'promo_seasonal_haroonabad',
    enabled: typeof input.enabled === 'boolean' ? input.enabled : current.enabled,
    badgeText: nextBadge,
    title: nextTitle,
    description: nextDescription,
    highlights: nextHighlights,
    ctaLabel: nextCtaLabel,
    ctaTarget: nextCtaTarget,
    imageUrl: nextImageUrl,
    updatedAt: nowIso,
  };
}
