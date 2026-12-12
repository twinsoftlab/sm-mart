import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DELIVERY_TRACKING_STAGES,
  getOrderTrackingStage,
  isValidOrderNumberFormat,
  normalizeOrderNumberInput,
  toPublicOrderTracking,
} from './tracking';
import { Order } from './types';

function makeSampleOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord_test_1',
    orderNumber: 'SMM-2026-000001',
    userId: 'user_secret_123',
    isGuest: false,
    customerName: 'Ayesha Siddiqui',
    whatsapp: '0300-9876543',
    email: 'ayesha@example.com',
    city: 'Haroonabad',
    areaId: 'zone_model_town',
    areaName: 'Model Town Haroonabad',
    fullAddress: 'House 44, Street 9, Private Lane',
    deliveryInstructions: 'Ring bell twice',
    deliveryDate: '2026-12-06',
    deliverySlotId: 'slot_evening',
    deliverySlotLabel: 'Evening (4:00 PM - 7:00 PM)',
    items: [
      {
        id: 'oi_1',
        productId: 'prod_atta',
        productName: 'Whole Wheat Chakki Atta',
        sku: 'SMM-AT-10',
        unit: 'KG',
        productType: 'packaged',
        variantLabel: '10 KG Bag',
        unitPricePaisa: 135000,
        orderedQuantity: 1,
        estimatedLineTotalPaisa: 135000,
        finalLineTotalPaisa: 135000,
        picked: true,
      },
    ],
    subtotalPaisa: 135000,
    discountPaisa: 0,
    deliveryFeePaisa: 0,
    deliveryFeeConfirmed: false,
    estimatedTotalPaisa: 135000,
    finalTotalPaisa: 135000,
    status: 'out_for_delivery',
    paymentMethod: 'cod',
    paymentStatus: 'pending',
    riderId: 'rider_1',
    riderName: 'Tariq Mahmood',
    statusHistory: [
      {
        status: 'new_order',
        note: 'Order placed.',
        actor: 'Ayesha Siddiqui',
        timestamp: '2026-12-06T09:00:00.000Z',
      },
      {
        status: 'out_for_delivery',
        note: 'Dispatched with Haroonabad rider.',
        actor: 'SM MART Dispatch',
        timestamp: '2026-12-06T11:30:00.000Z',
      },
    ],
    priceChangeHistory: [],
    createdAt: '2026-12-06T09:00:00.000Z',
    updatedAt: '2026-12-06T11:30:00.000Z',
    ...overrides,
  };
}

test('order number normalization and format validation', () => {
  assert.equal(normalizeOrderNumberInput(' #smm-2026-000001 '), 'SMM-2026-000001');
  assert.equal(normalizeOrderNumberInput('smm-2026-000042'), 'SMM-2026-000042');
  assert.equal(isValidOrderNumberFormat('SMM-2026-000001'), true);
  assert.equal(isValidOrderNumberFormat('SMM-2026-12345678'), true);
  assert.equal(isValidOrderNumberFormat('INVALID-123'), false);
  assert.equal(isValidOrderNumberFormat('SMM-26-1'), false);
});

test('delivery tracking stage maps all lifecycle statuses cleanly', () => {
  assert.equal(DELIVERY_TRACKING_STAGES.length, 5);
  assert.equal(getOrderTrackingStage('new_order').stepIndex, 0);
  assert.equal(getOrderTrackingStage('picking').stepIndex, 1);
  assert.equal(getOrderTrackingStage('packed').stepIndex, 2);
  assert.equal(getOrderTrackingStage('out_for_delivery').stepIndex, 3);
  assert.equal(getOrderTrackingStage('delivered').stepIndex, 4);
  assert.equal(getOrderTrackingStage('delivered').tone, 'success');
  assert.equal(getOrderTrackingStage('cancelled').isException, true);
  assert.equal(getOrderTrackingStage('substitution_review').tone, 'warning');
});

test('toPublicOrderTracking redacts customer PII while preserving delivery details', () => {
  const order = makeSampleOrder();
  const publicView = toPublicOrderTracking(order);
  const serialized = JSON.stringify(publicView);

  assert.equal(publicView.orderNumber, 'SMM-2026-000001');
  assert.equal(publicView.areaName, 'Model Town Haroonabad');
  assert.equal(publicView.itemCount, 1);
  assert.equal(publicView.riderName, 'Tariq');
  assert.equal(publicView.statusHistory[0].actor, 'Customer');
  assert.equal(publicView.statusHistory[1].actor, 'SM MART Dispatch');

  assert.equal(serialized.includes('Ayesha'), false);
  assert.equal(serialized.includes('0300-9876543'), false);
  assert.equal(serialized.includes('ayesha@example.com'), false);
  assert.equal(serialized.includes('House 44'), false);
  assert.equal(serialized.includes('user_secret_123'), false);
});
