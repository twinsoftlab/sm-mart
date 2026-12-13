import { PriceDropAlert, Product } from './types.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function getEffectiveProductPricePaisa(
  product: Pick<Product, 'sellingPricePaisa' | 'discountPricePaisa'>
): number {
  if (
    typeof product.discountPricePaisa === 'number' &&
    product.discountPricePaisa > 0 &&
    product.discountPricePaisa < product.sellingPricePaisa
  ) {
    return product.discountPricePaisa;
  }
  return product.sellingPricePaisa;
}

export function normalizeAlertEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function isValidAlertEmail(raw: unknown): boolean {
  const email = normalizeAlertEmail(raw);
  return email.length >= 5 && email.length <= 180 && EMAIL_REGEX.test(email);
}

export function upsertPriceDropAlert(
  existingAlerts: PriceDropAlert[],
  input: {
    product: Pick<
      Product,
      'id' | 'name' | 'slug' | 'sellingPricePaisa' | 'discountPricePaisa'
    >;
    email: string;
    nowIso?: string;
  }
): {
  alerts: PriceDropAlert[];
  alert: PriceDropAlert;
  alreadySubscribed: boolean;
} {
  const email = normalizeAlertEmail(input.email);
  const nowIso = input.nowIso || new Date().toISOString();
  const currentPricePaisa = getEffectiveProductPricePaisa(input.product);

  const activeExisting = existingAlerts.find(
    (a) =>
      a.productId === input.product.id &&
      a.email === email &&
      a.status === 'active'
  );

  if (activeExisting) {
    return {
      alerts: existingAlerts,
      alert: activeExisting,
      alreadySubscribed: true,
    };
  }

  const newAlert: PriceDropAlert = {
    id: `pda_${input.product.id}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`,
    productId: input.product.id,
    productName: input.product.name,
    productSlug: input.product.slug,
    email,
    subscribedPricePaisa: currentPricePaisa,
    status: 'active',
    createdAt: nowIso,
  };

  return {
    alerts: [newAlert, ...existingAlerts],
    alert: newAlert,
    alreadySubscribed: false,
  };
}

export function removePriceDropAlert(
  existingAlerts: PriceDropAlert[],
  productId: string,
  emailRaw: string
): { alerts: PriceDropAlert[]; removed: boolean } {
  const email = normalizeAlertEmail(emailRaw);
  const next = existingAlerts.filter(
    (a) => !(a.productId === productId && a.email === email && a.status === 'active')
  );
  return {
    alerts: next,
    removed: next.length < existingAlerts.length,
  };
}

export function triggerPriceDropAlertsForProduct(
  existingAlerts: PriceDropAlert[],
  input: {
    productId: string;
    previousPricePaisa: number;
    nextPricePaisa: number;
    nowIso?: string;
  }
): {
  alerts: PriceDropAlert[];
  triggeredAlerts: PriceDropAlert[];
} {
  if (input.nextPricePaisa >= input.previousPricePaisa) {
    return { alerts: existingAlerts, triggeredAlerts: [] };
  }

  const nowIso = input.nowIso || new Date().toISOString();
  const triggeredAlerts: PriceDropAlert[] = [];

  const updated = existingAlerts.map((alert) => {
    if (
      alert.productId === input.productId &&
      alert.status === 'active' &&
      input.nextPricePaisa < alert.subscribedPricePaisa
    ) {
      const notified: PriceDropAlert = {
        ...alert,
        status: 'notified',
        notifiedAt: nowIso,
        notifiedPricePaisa: input.nextPricePaisa,
      };
      triggeredAlerts.push(notified);
      return notified;
    }
    return alert;
  });

  return {
    alerts: updated,
    triggeredAlerts,
  };
}

export function countActivePriceAlertsByProduct(
  alerts: PriceDropAlert[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const alert of alerts) {
    if (alert.status === 'active') {
      counts[alert.productId] = (counts[alert.productId] || 0) + 1;
    }
  }
  return counts;
}
