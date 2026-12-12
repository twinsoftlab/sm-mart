import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScaledDimensions,
  isSupportedImageFileType,
  MAX_PRODUCT_IMAGES,
  normalizeProductImages,
  removeProductImageAt,
  sanitizeProductImageUrl,
  setPrimaryProductImage,
} from './productMedia.ts';

test('sanitizeProductImageUrl permits local assets, https URLs, and safe raster data URLs while blocking SVG/XSS', () => {
  assert.equal(
    sanitizeProductImageUrl('/assets/aistudio/item.jpeg'),
    '/assets/aistudio/item.jpeg'
  );
  assert.equal(
    sanitizeProductImageUrl('/src/assets/images/sugar.jpg'),
    '/src/assets/images/sugar.jpg'
  );
  assert.equal(
    sanitizeProductImageUrl('https://cdn.example.com/sugar.webp'),
    'https://cdn.example.com/sugar.webp'
  );
  assert.equal(
    sanitizeProductImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  );

  // Reject unsafe schemes, SVG data URLs, and traversal paths
  assert.equal(sanitizeProductImageUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeProductImageUrl('http://insecure.example.com/a.jpg'), undefined);
  assert.equal(
    sanitizeProductImageUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='),
    undefined
  );
  assert.equal(sanitizeProductImageUrl('/assets/../secret.png'), undefined);
});

test('normalizeProductImages deduplicates, removes invalid items, and caps count cleanly', () => {
  const result = normalizeProductImages([
    'https://cdn.example.com/one.jpg',
    'https://cdn.example.com/one.jpg',
    'javascript:evil()',
    '/assets/aistudio/two.png',
    'data:image/webp;base64,UklGRh4AAABXRUJQ',
    'https://cdn.example.com/four.jpg',
    'https://cdn.example.com/five.jpg',
    'https://cdn.example.com/six.jpg',
  ]);
  assert.equal(result.length, MAX_PRODUCT_IMAGES);
  assert.deepEqual(result, [
    'https://cdn.example.com/one.jpg',
    '/assets/aistudio/two.png',
    'data:image/webp;base64,UklGRh4AAABXRUJQ',
    'https://cdn.example.com/four.jpg',
    'https://cdn.example.com/five.jpg',
  ]);
});

test('setPrimaryProductImage and removeProductImageAt update image ordering cleanly', () => {
  const list = ['imgA', 'imgB', 'imgC'];
  assert.deepEqual(setPrimaryProductImage(list, 2), ['imgC', 'imgA', 'imgB']);
  assert.deepEqual(setPrimaryProductImage(list, 0), ['imgA', 'imgB', 'imgC']);
  assert.deepEqual(removeProductImageAt(list, 1), ['imgA', 'imgC']);
});

test('computeScaledDimensions keeps aspect ratio within max dimension', () => {
  assert.deepEqual(computeScaledDimensions(1600, 1200, 800), { width: 800, height: 600 });
  assert.deepEqual(computeScaledDimensions(400, 300, 800), { width: 400, height: 300 });
  assert.equal(isSupportedImageFileType('image/jpeg'), true);
  assert.equal(isSupportedImageFileType('image/svg+xml'), false);
  assert.equal(isSupportedImageFileType('', 'sugar-pack.webp'), true);
});

test('POST /api/admin/products saves uploaded product photo and GET /api/bootstrap exposes it to customers', { skip: !process.env.DATABASE_URL ? 'Set DATABASE_URL to run Neon DB integration test' : false }, async () => {
  const prevPasscode = process.env.ADMIN_PASSCODE;
  const prevSkipListen = process.env.SM_MART_SKIP_LISTEN;
  process.env.ADMIN_PASSCODE = 'test-passcode-9988';
  process.env.SM_MART_SKIP_LISTEN = '1';
  const { createApiApp } = await import('../../server.ts');
  const app = createApiApp();
  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'test-passcode-9988', role: 'super_admin' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = (await loginRes.json()) as { token: string };

    const bootBeforeRes = await fetch(`${baseUrl}/api/bootstrap`);
    const bootBefore = (await bootBeforeRes.json()) as { products: Array<Record<string, unknown>> };
    const sugar = bootBefore.products.find((p) => p.sku === 'SMM-RSH-001');
    assert.ok(sugar);

    const uploadedDataUrl = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const saveRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...sugar,
        images: [uploadedDataUrl],
      }),
    });
    assert.equal(saveRes.status, 200);
    const savedBody = (await saveRes.json()) as { product: { images: string[] } };
    assert.deepEqual(savedBody.product.images, [uploadedDataUrl]);

    const bootAfterRes = await fetch(`${baseUrl}/api/bootstrap`);
    const bootAfter = (await bootAfterRes.json()) as {
      products: Array<{ sku: string; images: string[] }>;
    };
    const updatedSugar = bootAfter.products.find((p) => p.sku === 'SMM-RSH-001');
    assert.ok(updatedSugar);
    assert.equal(updatedSugar.images[0], uploadedDataUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevPasscode === undefined) {
      delete process.env.ADMIN_PASSCODE;
    } else {
      process.env.ADMIN_PASSCODE = prevPasscode;
    }
    if (prevSkipListen === undefined) {
      delete process.env.SM_MART_SKIP_LISTEN;
    } else {
      process.env.SM_MART_SKIP_LISTEN = prevSkipListen;
    }
  }
});
