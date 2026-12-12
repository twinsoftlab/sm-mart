import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../../server.ts';
import type { AnalyticsSummary } from './commerce.ts';
import { buildOrderInvoiceData } from './invoice.ts';
import { INITIAL_PRODUCTS } from './seedData.ts';
import type { Order, Product, ProductBatch, InventoryMovement, Rider } from './types.ts';

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const app = createApiApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('End-to-end order lifecycle propagates through storefront, WhatsApp, inventory, FEFO batches, picking, admin KPIs, rider delivery & invoice', { skip: !process.env.DATABASE_URL ? 'Set DATABASE_URL to run Neon DB integration test' : false }, async () => {
  await withServer(async (baseUrl) => {
    const sugarSeed = INITIAL_PRODUCTS.find((p) => p.id === 'prod_sugar')!;
    const riceSeed = INITIAL_PRODUCTS.find((p) => p.id === 'prod_basmati')!;

    // 1. Register a customer account and sign in
    const regResp = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ayesha Raza',
        email: 'ayesha.raza@example.com',
        whatsapp: '0334-1122334',
        password: 'password123',
      }),
    });
    assert.equal(regResp.status, 200);
    const regData = (await regResp.json()) as { token: string; user: { id: string } };
    assert.ok(regData.token);

    // 2. Customer places a Storefront COD order (weighted sugar + basmati rice)
    const storefrontResp = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.token}`,
      },
      body: JSON.stringify({
        customerName: 'Ayesha Raza',
        whatsapp: '0334-1122334',
        email: 'ayesha.raza@example.com',
        city: 'Haroonabad',
        areaId: 'zone_model_town',
        fullAddress: 'House 22, Street 5, Model Town, Haroonabad',
        deliveryInstructions: 'Call on arrival',
        deliveryDate: '2026-12-10',
        deliverySlotId: 'slot_morning',
        paymentMethod: 'cod',
        orderSource: 'storefront',
        items: [
          {
            productId: 'prod_sugar',
            variantId: 'v_sugar_1',
            variantLabel: '1 KG',
            unitPricePaisa: 18000,
            quantity: 2,
            estimatedWeightGrams: 1000,
          },
          {
            productId: 'prod_basmati',
            variantId: 'v_rice_2',
            variantLabel: '2 KG',
            unitPricePaisa: 71000,
            quantity: 1,
            estimatedWeightGrams: 2000,
          },
        ],
      }),
    });
    assert.equal(storefrontResp.status, 201);
    const storefrontPayload = (await storefrontResp.json()) as { order: Order };
    const order1 = storefrontPayload.order;
    assert.equal(order1.orderSource, 'storefront');
    assert.equal(order1.status, 'new_order');
    assert.equal(order1.items.length, 2);

    // 3. Guest places a WhatsApp Express checkout order
    const waResp = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Hamza Tariq',
        whatsapp: '0300-7788990',
        email: '',
        city: 'Haroonabad',
        areaId: 'zone_quaid_azam_road',
        fullAddress: 'Shop 8, Quaid-e-Azam Road, Haroonabad',
        deliveryDate: '2026-12-10',
        deliverySlotId: 'slot_afternoon',
        paymentMethod: 'bank_transfer',
        orderSource: 'whatsapp',
        items: [
          {
            productId: 'prod_sugar',
            variantId: 'v_sugar_1',
            variantLabel: '1 KG',
            unitPricePaisa: 18000,
            quantity: 3,
            estimatedWeightGrams: 1000,
          },
        ],
      }),
    });
    assert.equal(waResp.status, 201);
    const waPayload = (await waResp.json()) as { order: Order };
    const order2 = waPayload.order;
    assert.equal(order2.orderSource, 'whatsapp');
    assert.equal(order2.paymentStatus, 'awaiting_whatsapp_confirmation');

    // 4. Verify customer's /api/orders/mine returns only her order and /api/orders/track works
    const mineResp = await fetch(`${baseUrl}/api/orders/mine`, {
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.equal(mineResp.status, 200);
    const mineData = (await mineResp.json()) as { orders: Order[] };
    assert.equal(mineData.orders.length, 1);
    assert.equal(mineData.orders[0].orderNumber, order1.orderNumber);

    const trackResp = await fetch(`${baseUrl}/api/orders/track/${order2.orderNumber}`);
    assert.equal(trackResp.status, 200);
    const trackData = (await trackResp.json()) as { tracking: { orderNumber: string; itemCount: number } };
    assert.equal(trackData.tracking.orderNumber, order2.orderNumber);
    assert.equal(trackData.tracking.itemCount, 1);

    // 5. Verify customer cannot hit admin overview (403)
    const forbiddenAdmin = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.equal(forbiddenAdmin.status, 403);

    // 6. Setup / authenticate Super Admin and check all operational modules via /api/admin/overview
    const statusResp = await fetch(`${baseUrl}/api/auth/admin/status`);
    const statusJson = (await statusResp.json()) as { requiresInitialClaim: boolean };
    const setupOrLoginResp = await fetch(
      `${baseUrl}${statusJson.requiresInitialClaim ? '/api/auth/admin/setup' : '/api/auth/admin/login'}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'admin1234', role: 'super_admin' }),
      }
    );
    assert.equal(setupOrLoginResp.status, 200);
    const adminAuth = (await setupOrLoginResp.json()) as { token: string };

    const overviewResp = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${adminAuth.token}` },
    });
    assert.equal(overviewResp.status, 200);
    const overview = (await overviewResp.json()) as {
      analytics: AnalyticsSummary;
      products: Product[];
      batches: ProductBatch[];
      movements: InventoryMovement[];
      orders: Order[];
      riders: Rider[];
    };

    // Stock, FEFO batch & ledger movement checks
    const updatedSugar = overview.products.find((p) => p.id === 'prod_sugar')!;
    const updatedRice = overview.products.find((p) => p.id === 'prod_basmati')!;
    assert.equal(updatedSugar.availableStock, sugarSeed.availableStock - 5); // 2 + 3
    assert.equal(updatedRice.availableStock, riceSeed.availableStock - 1);

    const sugarBatchesQty = overview.batches
      .filter((b) => b.productId === 'prod_sugar')
      .reduce((sum, b) => sum + b.quantity, 0);
    assert.equal(sugarBatchesQty, sugarSeed.availableStock - 5);

    const sugarMovements = overview.movements.filter(
      (m) => m.productId === 'prod_sugar' && m.type === 'deduct'
    );
    assert.equal(sugarMovements.length, 2);

    // Dashboard KPIs
    assert.equal(overview.orders.length, 2);
    assert.equal(overview.analytics.totalOrders, 2);
    assert.equal(overview.analytics.pendingOrders, 2);
    assert.equal(overview.analytics.totalSalesPaisa, order1.finalTotalPaisa + order2.finalTotalPaisa);
    assert.equal(overview.analytics.codPendingPaisa, order1.finalTotalPaisa);

    // 7. Picking & actual weight adjustment on Storefront Order #1 -> verify price & invoice recalculation
    const sugarItem = order1.items.find((i) => i.productId === 'prod_sugar')!;
    const pickResp = await fetch(`${baseUrl}/api/admin/orders/${order1.id}/picking`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminAuth.token}`,
      },
      body: JSON.stringify({
        updates: [
          {
            itemId: sugarItem.id,
            picked: true,
            actualWeightGrams: 1100, // +10% -> Rs. 360 -> Rs. 396
          },
        ],
        nextStatus: 'packed',
        note: 'Weighed & packed at SM MART counter',
      }),
    });
    assert.equal(pickResp.status, 200);
    const pickedData = (await pickResp.json()) as { order: Order };
    assert.equal(pickedData.order.status, 'packed');
    assert.equal(pickedData.order.finalTotalPaisa, 39600 + 71000);

    const packedInvoice = buildOrderInvoiceData(pickedData.order);
    assert.equal(packedInvoice.balanceDuePaisa, 110600);
    assert.match(packedInvoice.lineItems[0].subtitle, /Weighed: 1100g/);

    // 8. Assign Rider -> Out for Delivery -> Rider Marks Delivered with COD Collected
    const rider = overview.riders[0];
    const dispatchResp = await fetch(`${baseUrl}/api/admin/orders/${order1.id}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminAuth.token}`,
      },
      body: JSON.stringify({
        status: 'out_for_delivery',
        riderId: rider.id,
        note: `Dispatched with ${rider.name}`,
      }),
    });
    assert.equal(dispatchResp.status, 200);
    const dispatched = ((await dispatchResp.json()) as { order: Order }).order;
    assert.equal(dispatched.status, 'out_for_delivery');
    assert.equal(dispatched.riderId, rider.id);
    assert.equal(dispatched.riderName, rider.name);

    const deliverResp = await fetch(`${baseUrl}/api/admin/orders/${order1.id}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminAuth.token}`,
      },
      body: JSON.stringify({
        status: 'delivered',
        codCollectedPaisa: dispatched.finalTotalPaisa,
        deliveryNote: 'Delivered to gate & COD received',
      }),
    });
    assert.equal(deliverResp.status, 200);
    const delivered = ((await deliverResp.json()) as { order: Order }).order;
    assert.equal(delivered.status, 'delivered');
    assert.equal(delivered.paymentStatus, 'cod_collected');

    // Final invoice shows 0 Balance Due after COD collection
    const deliveredInvoice = buildOrderInvoiceData(delivered);
    assert.equal(deliveredInvoice.isPaidInFull, true);
    assert.equal(deliveredInvoice.balanceDuePaisa, 0);
    assert.equal(deliveredInvoice.riderLabel, rider.name);

    // Final overview reflects delivered count & collected COD
    const overviewAfter = (await (
      await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
      })
    ).json()) as { analytics: AnalyticsSummary };
    assert.equal(overviewAfter.analytics.deliveredOrders, 1);
    assert.equal(overviewAfter.analytics.codCollectedPaisa, delivered.finalTotalPaisa);
    assert.equal(overviewAfter.analytics.codPendingPaisa, 0);
  });
});
