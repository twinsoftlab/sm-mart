import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countOrdersByFilterTab,
  filterOrdersForAdmin,
  getNextWorkflowStage,
  matchesOrderSearch,
} from './orderWorkflow';
import { OrderStatus } from './types';

const sampleOrders = [
  {
    id: 'o1',
    orderNumber: 'SMM-2026-000001',
    customerName: 'Usman Ali',
    whatsapp: '0334-1112233',
    areaName: 'Model Town',
    fullAddress: 'House 12, Street 4',
    status: 'new_order' as OrderStatus,
  },
  {
    id: 'o2',
    orderNumber: 'SMM-2026-000002',
    customerName: 'Fatima Noor',
    whatsapp: '0300-9988776',
    areaName: 'Quaid-e-Azam Road',
    fullAddress: 'Shop 9 Main Bazar',
    status: 'packed' as OrderStatus,
  },
  {
    id: 'o3',
    orderNumber: 'SMM-2026-000003',
    customerName: 'Bilal Tariq',
    whatsapp: '0321-5554433',
    areaName: 'Railway Colony',
    fullAddress: 'Quarter 7',
    status: 'out_for_delivery' as OrderStatus,
  },
  {
    id: 'o4',
    orderNumber: 'SMM-2026-000004',
    customerName: 'Sana Khan',
    whatsapp: '0345-7776655',
    areaName: 'Model Town',
    fullAddress: 'Block B',
    status: 'delivered' as OrderStatus,
  },
];

test('filterOrdersForAdmin filters accurately by tab and Order ID/phone search', () => {
  assert.equal(filterOrdersForAdmin(sampleOrders, 'all', '').length, 4);
  assert.equal(filterOrdersForAdmin(sampleOrders, 'pending', '').length, 1);
  assert.equal(filterOrdersForAdmin(sampleOrders, 'packing', '').length, 1);
  assert.equal(filterOrdersForAdmin(sampleOrders, 'out_for_delivery', '').length, 1);
  assert.equal(filterOrdersForAdmin(sampleOrders, 'delivered', '').length, 1);

  const byOrderId = filterOrdersForAdmin(sampleOrders, 'all', '000003');
  assert.equal(byOrderId.length, 1);
  assert.equal(byOrderId[0].customerName, 'Bilal Tariq');

  const byPhoneDigits = filterOrdersForAdmin(sampleOrders, 'all', '03009988');
  assert.equal(byPhoneDigits.length, 1);
  assert.equal(byPhoneDigits[0].orderNumber, 'SMM-2026-000002');
});

test('countOrdersByFilterTab summarizes all status buckets', () => {
  const counts = countOrdersByFilterTab(sampleOrders);
  assert.deepEqual(counts, {
    all: 4,
    pending: 1,
    confirmed: 0,
    packing: 1,
    out_for_delivery: 1,
    delivered: 1,
    cancelled: 0,
  });
});

test('getNextWorkflowStage advances Pending -> Confirmed -> Packed -> Out for Delivery -> Delivered', () => {
  assert.equal(getNextWorkflowStage('new_order')?.nextStatus, 'confirmed');
  assert.equal(getNextWorkflowStage('confirmed')?.nextStatus, 'packed');
  assert.equal(getNextWorkflowStage('packed')?.nextStatus, 'out_for_delivery');
  assert.equal(getNextWorkflowStage('packed')?.requiresRider, true);
  assert.equal(getNextWorkflowStage('out_for_delivery')?.nextStatus, 'delivered');
  assert.equal(getNextWorkflowStage('delivered'), null);
  assert.equal(matchesOrderSearch(sampleOrders[0], 'Usman'), true);
});
