import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOrderInvoiceData } from './invoice.ts';
import type { Order } from './types.ts';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord_test_1',
    orderNumber: 'SMM-2026-000105',
    userId: 'usr_1',
    isGuest: false,
    customerName: 'Bilal Ahmed',
    whatsapp: '0300-5551234',
    email: 'bilal@example.com',
    city: 'Haroonabad',
    areaId: 'zone_model_town',
    areaName: 'Model Town',
    fullAddress: 'House 14, Street 3, Model Town, Haroonabad',
    deliveryInstructions: 'Ring bell at main gate',
    deliveryDate: '2026-12-10',
    deliverySlotId: 'slot_morning',
    deliverySlotLabel: 'Morning (9 AM - 12 PM)',
    items: [
      {
        id: 'oi_1',
        productId: 'prod_sugar',
        productName: 'Refined White Cane Sugar',
        sku: 'SMM-RSH-001',
        unit: 'KG',
        productType: 'weight_based',
        variantLabel: '1 KG Pack',
        unitPricePaisa: 18000,
        orderedQuantity: 2,
        estimatedWeightGrams: 1000,
        actualWeightGrams: 980,
        estimatedLineTotalPaisa: 36000,
        finalLineTotalPaisa: 35280,
        picked: true,
      },
      {
        id: 'oi_2',
        productId: 'prod_tea',
        productName: 'Lipton Yellow Label Tea',
        sku: 'SMM-RSH-002',
        unit: 'Packet',
        productType: 'simple',
        variantLabel: '450g Pouch',
        unitPricePaisa: 95000,
        orderedQuantity: 1,
        estimatedLineTotalPaisa: 95000,
        finalLineTotalPaisa: 95000,
        picked: false,
      },
    ],
    subtotalPaisa: 130280,
    discountPaisa: 10000,
    deliveryFeePaisa: 5000,
    deliveryFeeConfirmed: true,
    estimatedTotalPaisa: 126000,
    finalTotalPaisa: 125280,
    couponCode: 'SMFRESH5',
    status: 'confirmed',
    paymentMethod: 'cod',
    paymentStatus: 'pending',
    statusHistory: [],
    priceChangeHistory: [],
    orderSource: 'storefront',
    createdAt: '2026-12-09T10:30:00.000Z',
    updatedAt: '2026-12-09T10:35:00.000Z',
    ...overrides,
  };
}

test('buildOrderInvoiceData builds itemized invoice view-model with weighed items and COD balance due', () => {
  const vm = buildOrderInvoiceData(makeOrder());
  assert.equal(vm.invoiceNumber, 'SMM-2026-000105');
  assert.equal(vm.orderSourceLabel, 'Website Storefront');
  assert.equal(vm.paymentMethodLabel, 'Cash on Delivery');
  assert.equal(vm.paymentStatusLabel, 'Pending');
  assert.equal(vm.isPaidInFull, false);
  assert.equal(vm.balanceDuePaisa, 125280);
  assert.equal(vm.lineItems.length, 2);
  assert.equal(vm.lineItems[0].index, 1);
  assert.match(vm.lineItems[0].subtitle, /Weighed: 980g/);
  assert.equal(vm.lineItems[0].lineAmountPaisa, 35280);
  assert.equal(vm.discountPaisa, 10000);
  assert.equal(vm.deliveryFeePaisa, 5000);
});

test('buildOrderInvoiceData zeroes balanceDuePaisa when COD is collected or bank transfer is paid', () => {
  const codPaid = buildOrderInvoiceData(
    makeOrder({
      status: 'delivered',
      paymentStatus: 'cod_collected',
      codCollectedPaisa: 125280,
      riderName: 'Tariq Rider',
      orderSource: 'whatsapp',
    })
  );
  assert.equal(codPaid.isPaidInFull, true);
  assert.equal(codPaid.balanceDuePaisa, 0);
  assert.equal(codPaid.paidAmountPaisa, 125280);
  assert.equal(codPaid.riderLabel, 'Tariq Rider');
  assert.equal(codPaid.orderSourceLabel, 'WhatsApp Checkout');

  const bankPaid = buildOrderInvoiceData(
    makeOrder({
      paymentMethod: 'bank_transfer',
      paymentStatus: 'paid',
    })
  );
  assert.equal(bankPaid.isPaidInFull, true);
  assert.equal(bankPaid.balanceDuePaisa, 0);
});

test('buildOrderInvoiceData handles item substitutions cleanly', () => {
  const vm = buildOrderInvoiceData(
    makeOrder({
      items: [
        {
          id: 'oi_sub',
          productId: 'prod_1',
          productName: 'Tapal Danedar 450g',
          sku: 'SMM-TEA-1',
          unit: 'Packet',
          productType: 'simple',
          variantLabel: '450g',
          unitPricePaisa: 90000,
          orderedQuantity: 1,
          pickedQuantity: 1,
          estimatedLineTotalPaisa: 90000,
          finalLineTotalPaisa: 98000,
          picked: true,
          unavailable: true,
          substituteProductName: 'Tapal Danedar Gold 475g',
          substituteUnitPricePaisa: 98000,
        },
      ],
      subtotalPaisa: 98000,
      discountPaisa: 0,
      deliveryFeePaisa: 0,
      finalTotalPaisa: 98000,
    })
  );
  assert.equal(vm.lineItems[0].title, 'Tapal Danedar Gold 475g');
  assert.match(vm.lineItems[0].subtitle, /Substituted for Tapal Danedar 450g/);
  assert.equal(vm.lineItems[0].unitRatePaisa, 98000);
});
