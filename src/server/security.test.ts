import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createScopedToken,
  hashPassword,
  parseCookies,
  signToken,
  timingSafeCompareText,
  verifyPassword,
  verifyScopedToken,
  verifyToken,
} from './security.ts';
import {
  buildCloudinaryThumbnailUrl,
  extractCloudinaryPublicId,
} from './cloudinary.ts';

test('Password hashing and verification using scrypt + timingSafeEqual', () => {
  const { hash, salt } = hashPassword('SMMart@Haroonabad2026');
  assert.equal(verifyPassword('SMMart@Haroonabad2026', hash, salt), true);
  assert.equal(verifyPassword('wrong-password', hash, salt), false);
});

test('Session token signing, verification, and tamper rejection', () => {
  const token = signToken({
    userId: 'cust_1234',
    email: 'shopper@example.com',
    name: 'Test Shopper',
    role: 'customer',
  });
  const payload = verifyToken(token);
  assert.ok(payload);
  assert.equal(payload.userId, 'cust_1234');
  assert.equal(payload.role, 'customer');

  const tampered = token.slice(0, -4) + 'aaaa';
  assert.equal(verifyToken(tampered), null);
});

test('Scoped action tokens and timing-safe text comparison', () => {
  const tok = createScopedToken('order_action', 'SMM-2026-000001');
  assert.equal(verifyScopedToken('order_action', 'SMM-2026-000001', tok), true);
  assert.equal(verifyScopedToken('order_action', 'SMM-2026-000002', tok), false);
  assert.equal(timingSafeCompareText('secret123', 'secret123'), true);
  assert.equal(timingSafeCompareText('secret123', 'secret124'), false);
});

test('Cookie header parsing handles encoded values cleanly', () => {
  const parsed = parseCookies('smmart_session=abc.def; smmart_cart_id=gc_123');
  assert.equal(parsed.smmart_session, 'abc.def');
  assert.equal(parsed.smmart_cart_id, 'gc_123');
});

test('Cloudinary public_id extraction and thumbnail optimization URL builder', () => {
  const sampleUrl =
    'https://res.cloudinary.com/demo/image/upload/v1730000000/sm-mart/products/sugar_1kg.webp';
  assert.equal(extractCloudinaryPublicId(sampleUrl), 'sm-mart/products/sugar_1kg');
  assert.equal(
    extractCloudinaryPublicId('https://example.com/other/image.jpg'),
    null
  );
  const thumb = buildCloudinaryThumbnailUrl(sampleUrl, 300, 300);
  assert.equal(
    thumb,
    'https://res.cloudinary.com/demo/image/upload/c_fill,w_300,h_300,f_auto,q_auto/v1730000000/sm-mart/products/sugar_1kg.webp'
  );
});
