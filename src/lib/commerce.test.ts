import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppUrl,
  calculateAnalyticsSummary,
  calculateCartSummary,
  calculateWeightPricePaisa,
  formatOrderNumber,
  formatPkr,
  recalculateOrderAfterWeighing,
  selectFefoBatches,
} from './commerce';
import {
  INITIAL_CATEGORIES,
  INITIAL_COUPONS,
  INITIAL_PRODUCTS,
  INITIAL_SERVICE_ZONES,
  INITIAL_STORE_SETTINGS,
} from './seedData';
import { Order, ProductBatch, SM_MART_INFO } from './types';

test('formatPkr formats integer paisa accurately', () => {
  assert.equal(formatPkr(18000), 'Rs. 180');
  assert.equal(formatPkr(36000), 'Rs. 360');
  assert.equal(formatPkr(90000), 'Rs. 900');
  assert.equal(formatPkr(12550), 'Rs. 125.50');
});

test('weight-based pricing calculates sugar, basmati rice, and flour accurately', () => {
  // Sugar 1 KG = Rs. 180 -> 2 KG = Rs. 360, 5 KG = Rs. 900
  assert.equal(calculateWeightPricePaisa(18000, 'KG', 1000, 'grams_or_ml'), 18000);
  assert.equal(calculateWeightPricePaisa(18000, 'KG', 2000, 'grams_or_ml'), 36000);
  assert.equal(calculateWeightPricePaisa(18000, 'KG', 5000, 'grams_or_ml'), 90000);

  // Basmati Rs. 360/KG -> 500g = Rs. 180
  assert.equal(calculateWeightPricePaisa(36000, 'KG', 500, 'grams_or_ml'), 18000);

  // Oil Rs. 540/Litre -> 250ml = Rs. 135, 500ml = Rs. 270
  assert.equal(calculateWeightPricePaisa(54000, 'Litre', 250, 'grams_or_ml'), 13500);
  assert.equal(calculateWeightPricePaisa(54000, 'Litre', 500, 'grams_or_ml'), 27000);
});

test('cart summary does not invent delivery charges when admin has not confirmed rules', () => {
  const summary = calculateCartSummary(
    [
      {
        id: 'line_1',
        productId: 'prod_sugar',
        productName: 'Refined White Cane Sugar',
        productSlug: 'refined-white-cane-sugar',
        sku: 'SMM-RSH-001',
        categoryId: 'cat_rashan',
        unit: 'KG',
        productType: 'weight_based',
        variantLabel: '2 KG',
        unitPricePaisa: 36000,
        quantity: 5,
      },
    ],
    INITIAL_COUPONS[0], // 5% off >= Rs. 1500
    INITIAL_SERVICE_ZONES[0], // unconfirmed
    INITIAL_STORE_SETTINGS
  );

  assert.equal(summary.subtotalPaisa, 180000);
  assert.equal(summary.discountPaisa, 9000);
  assert.equal(summary.deliveryFeeConfirmed, false);
  assert.equal(summary.deliveryFeePaisa, 0);
  assert.equal(summary.totalPaisa, 171000);
});

test('cart summary applies admin-confirmed Haroonabad delivery fee and free threshold', () => {
  const confirmedSettings = { ...INITIAL_STORE_SETTINGS, deliveryConfigured: true };
  const confirmedZone = {
    ...INITIAL_SERVICE_ZONES[0],
    rulesConfirmed: true,
    chargePaisa: 12000, // Rs. 120
    minOrderPaisa: 50000, // Rs. 500
    freeDeliveryThresholdPaisa: 300000, // Rs. 3000
  };

  const belowFree = calculateCartSummary(
    [
      {
        id: 'line_1',
        productId: 'prod_sugar',
        productName: 'Sugar',
        productSlug: 'sugar',
        sku: 'SMM-1',
        categoryId: 'cat_rashan',
        unit: 'KG',
        productType: 'weight_based',
        variantLabel: '5 KG',
        unitPricePaisa: 90000,
        quantity: 1,
      },
    ],
    null,
    confirmedZone,
    confirmedSettings
  );

  assert.equal(belowFree.deliveryFeeConfirmed, true);
  assert.equal(belowFree.meetsMinimumOrder, true);
  assert.equal(belowFree.deliveryFeePaisa, 12000);
  assert.equal(belowFree.amountToFreeDeliveryPaisa, 210000);
  assert.equal(belowFree.totalPaisa, 102000);

  const aboveFree = calculateCartSummary(
    [
      {
        id: 'line_1',
        productId: 'prod_sugar',
        productName: 'Sugar',
        productSlug: 'sugar',
        sku: 'SMM-1',
        categoryId: 'cat_rashan',
        unit: 'KG',
        productType: 'weight_based',
        variantLabel: '5 KG',
        unitPricePaisa: 90000,
        quantity: 4, // Rs. 3600
      },
    ],
    null,
    confirmedZone,
    confirmedSettings
  );
  assert.equal(aboveFree.deliveryFeePaisa, 0);
  assert.equal(aboveFree.totalPaisa, 360000);
});

test('FEFO allocation prioritizes earliest expiry and blocks expired batches', () => {
  const batches: ProductBatch[] = [
    {
      id: 'b_exp',
      productId: 'prod_milk',
      batchNumber: 'OLD-EXP',
      expiryDate: '2026-12-01',
      quantity: 20,
      damagedQuantity: 0,
      unitCostPaisa: 20000,
      receivedAt: '2026-11-20T00:00:00.000Z',
    },
    {
      id: 'b_later',
      productId: 'prod_milk',
      batchNumber: 'LATER',
      expiryDate: '2026-12-25',
      quantity: 15,
      damagedQuantity: 0,
      unitCostPaisa: 20000,
      receivedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'b_sooner',
      productId: 'prod_milk',
      batchNumber: 'SOONER',
      expiryDate: '2026-12-10',
      quantity: 10,
      damagedQuantity: 2, // 8 usable
      unitCostPaisa: 20000,
      receivedAt: '2026-12-02T00:00:00.000Z',
    },
  ];

  const allocation = selectFefoBatches(batches, 12, '2026-12-05');
  assert.equal(allocation.blockedExpiredQty, 20);
  assert.equal(allocation.shortfall, 0);
  assert.equal(allocation.allocated[0].batchNumber, 'SOONER');
  assert.equal(allocation.allocated[0].quantity, 8);
  assert.equal(allocation.allocated[1].batchNumber, 'LATER');
  assert.equal(allocation.allocated[1].quantity, 4);
});

test('weighing recalculation adjusts total and flags prepaid increases', () => {
  const baseOrder: Order = {
    id: 'ord_1',
    orderNumber: 'SMM-2026-000001',
    userId: 'guest',
    isGuest: true,
    customerName: 'Usman',
    whatsapp: '0300-1234567',
    email: 'usman@example.com',
    city: 'Haroonabad',
    areaId: 'zone_model_town',
    areaName: 'Model Town Haroonabad',
    fullAddress: 'House 12, Street 4',
    deliveryInstructions: '',
    deliveryDate: '2026-12-06',
    deliverySlotId: 'slot_morning',
    deliverySlotLabel: 'Morning',
    items: [
      {
        id: 'oi_1',
        productId: 'prod_apples',
        productName: 'Crisp Swat Red Apples',
        sku: 'SMM-FRV-001',
        unit: 'KG',
        productType: 'weight_based',
        variantLabel: '1 KG',
        unitPricePaisa: 31000,
        orderedQuantity: 1,
        estimatedWeightGrams: 1000,
        estimatedLineTotalPaisa: 31000,
        finalLineTotalPaisa: 31000,
        picked: false,
      },
    ],
    subtotalPaisa: 31000,
    discountPaisa: 0,
    deliveryFeePaisa: 0,
    deliveryFeeConfirmed: true,
    estimatedTotalPaisa: 31000,
    finalTotalPaisa: 31000,
    status: 'picking',
    paymentMethod: 'safepay',
    paymentStatus: 'paid',
    statusHistory: [],
    priceChangeHistory: [],
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
  };

  const result = recalculateOrderAfterWeighing(
    baseOrder,
    [{ itemId: 'oi_1', picked: true, actualWeightGrams: 1100 }],
    '2026-12-05T11:00:00.000Z'
  );

  assert.equal(result.finalTotalPaisa, 34100);
  assert.equal(result.requiresPrepaidAuthorization, true);
  assert.ok(result.priceChangeRecord);
  assert.equal(result.priceChangeRecord.requiresCustomerApproval, true);
});

test('sequential order number formatting and business info constraints', () => {
  assert.equal(formatOrderNumber(1, 2026), 'SMM-2026-000001');
  assert.equal(formatOrderNumber(42, 2026), 'SMM-2026-000042');
  assert.equal(INITIAL_CATEGORIES.length, 9);
  assert.equal(SM_MART_INFO.whatsappDisplay, '0334-8472472');
  assert.ok(buildWhatsAppUrl('payment', 'SMM-2026-000001').startsWith('https://wa.me/923348472472?text='));
  assert.equal(SM_MART_INFO.bankTransferNotice.includes('WhatsApp'), true);
});

test('analytics computes gross profit and low-stock / expiry alerts accurately', () => {
  const batches: ProductBatch[] = [
    {
      id: 'b_soon',
      productId: 'prod_bread',
      batchNumber: 'B-SOON',
      expiryDate: '2026-12-10',
      quantity: 10,
      damagedQuantity: 0,
      unitCostPaisa: 15500,
      receivedAt: '2026-12-01T00:00:00.000Z',
    },
  ];
  const analytics = calculateAnalyticsSummary([], INITIAL_PRODUCTS, batches, '2026-12-05');
  assert.equal(analytics.expiringSoonBatches.length, 1);
  assert.ok(analytics.lowStockProducts.some((p) => p.id === 'prod_laundry_detergent'));
});
