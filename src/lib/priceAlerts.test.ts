import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countActivePriceAlertsByProduct,
  getEffectiveProductPricePaisa,
  isValidAlertEmail,
  removePriceDropAlert,
  triggerPriceDropAlertsForProduct,
  upsertPriceDropAlert,
} from './priceAlerts.ts';
import { PriceDropAlert } from './types.ts';

const SAMPLE_PRODUCT = {
  id: 'prod_basmati',
  name: 'Aged Super Kernel Basmati Rice',
  slug: 'aged-super-kernel-basmati-rice',
  sellingPricePaisa: 38000,
  discountPricePaisa: 35500,
};

test('getEffectiveProductPricePaisa uses discount price when lower than regular price', () => {
  assert.equal(getEffectiveProductPricePaisa(SAMPLE_PRODUCT), 35500);
  assert.equal(
    getEffectiveProductPricePaisa({
      sellingPricePaisa: 38000,
      discountPricePaisa: undefined,
    }),
    38000
  );
  assert.equal(
    getEffectiveProductPricePaisa({
      sellingPricePaisa: 38000,
      discountPricePaisa: 40000,
    }),
    38000
  );
});

test('isValidAlertEmail enforces clean email format', () => {
  assert.equal(isValidAlertEmail('  Shopper@Example.com '), true);
  assert.equal(isValidAlertEmail('bad-email'), false);
  assert.equal(isValidAlertEmail('missing@domain'), false);
  assert.equal(isValidAlertEmail(''), false);
});

test('upsertPriceDropAlert registers alert once and prevents duplicate active subscriptions', () => {
  const first = upsertPriceDropAlert([], {
    product: SAMPLE_PRODUCT,
    email: 'Customer@Haroonabad.pk ',
    nowIso: '2026-12-06T03:00:00.000Z',
  });
  assert.equal(first.alreadySubscribed, false);
  assert.equal(first.alerts.length, 1);
  assert.equal(first.alert.email, 'customer@haroonabad.pk');
  assert.equal(first.alert.subscribedPricePaisa, 35500);
  assert.equal(first.alert.status, 'active');

  const duplicate = upsertPriceDropAlert(first.alerts, {
    product: SAMPLE_PRODUCT,
    email: 'customer@haroonabad.pk',
    nowIso: '2026-12-06T03:05:00.000Z',
  });
  assert.equal(duplicate.alreadySubscribed, true);
  assert.equal(duplicate.alerts.length, 1);
});

test('triggerPriceDropAlertsForProduct marks matching active subscribers notified when price drops', () => {
  const initial: PriceDropAlert[] = [
    {
      id: 'pda_1',
      productId: 'prod_basmati',
      productName: SAMPLE_PRODUCT.name,
      productSlug: SAMPLE_PRODUCT.slug,
      email: 'a@example.com',
      subscribedPricePaisa: 35500,
      status: 'active',
      createdAt: '2026-12-06T03:00:00.000Z',
    },
    {
      id: 'pda_other',
      productId: 'prod_oil',
      productName: 'Pure Sunflower Cooking Oil',
      productSlug: 'pure-sunflower-cooking-oil',
      email: 'b@example.com',
      subscribedPricePaisa: 53500,
      status: 'active',
      createdAt: '2026-12-06T03:00:00.000Z',
    },
  ];

  // Price increase should trigger nothing
  const noDrop = triggerPriceDropAlertsForProduct(initial, {
    productId: 'prod_basmati',
    previousPricePaisa: 35500,
    nextPricePaisa: 36000,
  });
  assert.equal(noDrop.triggeredAlerts.length, 0);

  // Price drop triggers only prod_basmati alert
  const dropped = triggerPriceDropAlertsForProduct(initial, {
    productId: 'prod_basmati',
    previousPricePaisa: 35500,
    nextPricePaisa: 32000,
    nowIso: '2026-12-06T04:00:00.000Z',
  });
  assert.equal(dropped.triggeredAlerts.length, 1);
  assert.equal(dropped.triggeredAlerts[0].status, 'notified');
  assert.equal(dropped.triggeredAlerts[0].notifiedPricePaisa, 32000);
  assert.deepEqual(countActivePriceAlertsByProduct(dropped.alerts), {
    prod_oil: 1,
  });
});

test('removePriceDropAlert cancels only the matching active subscription', () => {
  const res = upsertPriceDropAlert([], {
    product: SAMPLE_PRODUCT,
    email: 'user@example.com',
  });
  const removed = removePriceDropAlert(res.alerts, 'prod_basmati', 'USER@example.com');
  assert.equal(removed.removed, true);
  assert.equal(removed.alerts.length, 0);
});
