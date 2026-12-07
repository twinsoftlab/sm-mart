import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildWhatsAppCartOrderUrl,
  getJazzCashAdapterStatus,
  resolveGatewayAvailability,
} from './src/lib/payments.ts';
import {
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
  INITIAL_SERVICE_ZONES,
  INITIAL_STORE_SETTINGS,
} from './src/lib/seedData.ts';
import { SM_MART_INFO } from './src/lib/types.ts';

function collectCodeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist') {
        out.push(...collectCodeFiles(full));
      }
    } else if (/\.(ts|tsx|html)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

test('Security spec: firestore.rules uses default-deny and isolates productCosts', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rules, /match \/productCosts\/\{productId\}/);
  assert.match(rules, /allow get: if isValidId\(productId\) && isAdmin\(\);/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
});

test('Official business details, Bank Transfer message & zero private bank info hold across source files', () => {
  assert.equal(SM_MART_INFO.name, 'SM MART');
  assert.equal(SM_MART_INFO.address, 'Quaid-e-Azam Road, Haroonabad, Pakistan.');
  assert.equal(SM_MART_INFO.whatsappDisplay, '0334-8472472');
  assert.equal(SM_MART_INFO.whatsappUrl, 'https://wa.me/923348472472');
  assert.equal(SM_MART_INFO.facebookUrl, 'https://www.facebook.com/share/p/1A2sgXo7Nj/');
  assert.equal(
    SM_MART_INFO.bankTransferNotice,
    'Please contact SM MART on WhatsApp to confirm bank transfer details.'
  );

  // Ensure private Meezan Bank / IBAN credentials are never present in source files
  const files = [...collectCodeFiles('src'), 'server.ts', 'index.html', '.env.example'];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(/meezan/i.test(content), false, `Found private bank name in ${file}`);
    assert.equal(/PK\d{2}[A-Z]{4}\d{10,}/i.test(content), false, `Found IBAN in ${file}`);
  }

  // Ensure initial store hours and delivery rules are not fabricated
  assert.equal(INITIAL_STORE_SETTINGS.hoursConfigured, false);
  assert.equal(INITIAL_STORE_SETTINGS.deliveryConfigured, false);
  for (const z of INITIAL_SERVICE_ZONES) {
    assert.equal(z.rulesConfirmed, false);
    assert.equal(z.chargePaisa, null);
    assert.equal(z.minOrderPaisa, null);
    assert.equal(z.freeDeliveryThresholdPaisa, null);
  }
});

test('Payment gateway availability works with zero JazzCash credentials and keeps JazzCash disabled for launch', () => {
  const launch = resolveGatewayAvailability({});
  assert.equal(launch.cod.enabled, true);
  assert.equal(launch.bank_transfer.enabled, true);
  assert.equal(
    launch.bank_transfer.notice,
    'Please contact SM MART on WhatsApp to confirm bank transfer details.'
  );
  assert.equal(launch.jazzcash.enabled, false);
  assert.equal(launch.easypaisa.enabled, false);
  assert.equal(launch.safepay.enabled, false);

  // JazzCash stays disabled unless explicitly activated with ENABLE_JAZZCASH='true' + credentials
  const partial = resolveGatewayAvailability({
    JAZZCASH_MERCHANT_ID: 'MC123',
    JAZZCASH_PASSWORD: 'pw',
    JAZZCASH_INTEGRITY_SALT: 'salt',
  });
  assert.equal(partial.jazzcash.enabled, false);

  const activated = resolveGatewayAvailability({
    ENABLE_JAZZCASH: 'true',
    JAZZCASH_MERCHANT_ID: 'MC123',
    JAZZCASH_PASSWORD: 'pw',
    JAZZCASH_INTEGRITY_SALT: 'salt',
  });
  assert.equal(activated.jazzcash.enabled, true);

  const adapterStatus = getJazzCashAdapterStatus({});
  assert.equal(adapterStatus.isReady, false);
  assert.equal(adapterStatus.merchantIdConfigured, false);

  const waOrderUrl = buildWhatsAppCartOrderUrl([], 'Model Town', 'Rs. 0');
  assert.ok(waOrderUrl.startsWith('https://wa.me/923348472472?text='));
});

test('All 11 initial grocery categories exist and products reference valid categories', () => {
  assert.equal(INITIAL_CATEGORIES.length, 11);
  const ids = new Set(INITIAL_CATEGORIES.map((c) => c.id));
  for (const prod of INITIAL_PRODUCTS) {
    assert.equal(ids.has(prod.categoryId), true, `Invalid categoryId on ${prod.sku}`);
  }
});
