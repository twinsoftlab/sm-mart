import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizePromoAnnouncementUpdate,
  normalizePromoHighlights,
  sanitizePromoImageUrl,
  sanitizePromoTarget,
  shouldShowPromoModal,
} from './promoModal.ts';
import { PromoAnnouncement } from './types.ts';

const SAMPLE_ANNOUNCEMENT: PromoAnnouncement = {
  id: 'promo_seasonal_haroonabad',
  enabled: true,
  badgeText: 'Seasonal Store Event · Haroonabad',
  title: 'Winter Rashan & Fresh Harvest Deals',
  description: 'Fresh arrivals and staple discounts at Quaid-e-Azam Road.',
  highlights: ['Code SMFRESH5: 5% off orders Rs. 1,500+'],
  ctaLabel: 'Browse Seasonal Offers',
  ctaTarget: '/offers',
  imageUrl: '/src/assets/images/cat_fruits_veg_1796539106368.jpg',
  updatedAt: '2026-12-05T10:00:00.000Z',
};

test('shouldShowPromoModal returns true only when enabled, titled, and not dismissed', () => {
  assert.equal(shouldShowPromoModal(SAMPLE_ANNOUNCEMENT, false), true);
  assert.equal(shouldShowPromoModal(SAMPLE_ANNOUNCEMENT, true), false);
  assert.equal(shouldShowPromoModal({ ...SAMPLE_ANNOUNCEMENT, enabled: false }, false), false);
  assert.equal(shouldShowPromoModal({ ...SAMPLE_ANNOUNCEMENT, title: '   ' }, false), false);
  assert.equal(shouldShowPromoModal(null, false), false);
});

test('sanitizePromoTarget allows safe store routes and official WhatsApp URL while blocking unsafe schemes', () => {
  assert.equal(sanitizePromoTarget('/offers'), '/offers');
  assert.equal(sanitizePromoTarget('  /daily-deals  '), '/daily-deals');
  assert.equal(
    sanitizePromoTarget('https://wa.me/923348472472?text=Hello'),
    'https://wa.me/923348472472?text=Hello'
  );
  assert.equal(sanitizePromoTarget('javascript:alert(1)'), '/offers');
  assert.equal(sanitizePromoTarget('data:text/html,<script>alert(1)</script>'), '/offers');
  assert.equal(sanitizePromoTarget('//evil.example.com/phish'), '/offers');
  assert.equal(sanitizePromoTarget('https://evil.example.com'), '/offers');
  assert.equal(sanitizePromoTarget(''), '/offers');
});

test('sanitizePromoImageUrl permits local assets and https images while rejecting dangerous URLs', () => {
  assert.equal(
    sanitizePromoImageUrl('/src/assets/images/hero_sm_mart_basket.jpg'),
    '/src/assets/images/hero_sm_mart_basket.jpg'
  );
  assert.equal(
    sanitizePromoImageUrl('/assets/aistudio/logo.jpeg'),
    '/assets/aistudio/logo.jpeg'
  );
  assert.equal(sanitizePromoImageUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizePromoImageUrl('data:image/svg+xml,<svg></svg>'), undefined);
  assert.equal(sanitizePromoImageUrl('http://insecure.example.com/a.jpg'), undefined);
  assert.equal(sanitizePromoImageUrl('   '), undefined);
});

test('normalizePromoHighlights trims blanks and limits to 4 concise entries', () => {
  assert.deepEqual(
    normalizePromoHighlights('  First deal  \n\nSecond deal\nThird\nFourth\nFifth ignored'),
    ['First deal', 'Second deal', 'Third', 'Fourth']
  );
});

test('normalizePromoAnnouncementUpdate toggles enabled state and sanitizes admin inputs', () => {
  const toggledOff = normalizePromoAnnouncementUpdate(
    SAMPLE_ANNOUNCEMENT,
    { enabled: false },
    '2026-12-06T00:00:00.000Z'
  );
  assert.equal(toggledOff.enabled, false);
  assert.equal(toggledOff.title, SAMPLE_ANNOUNCEMENT.title);
  assert.equal(toggledOff.updatedAt, '2026-12-06T00:00:00.000Z');

  const edited = normalizePromoAnnouncementUpdate(
    toggledOff,
    {
      enabled: true,
      title: '  Eid-ul-Fitr Preparation Bazaar  ',
      ctaTarget: 'javascript:alert(1)',
      highlights: ['A', '', 'B'],
    },
    '2026-12-06T01:00:00.000Z'
  );
  assert.equal(edited.enabled, true);
  assert.equal(edited.title, 'Eid-ul-Fitr Preparation Bazaar');
  assert.equal(edited.ctaTarget, '/offers');
  assert.deepEqual(edited.highlights, ['A', 'B']);
});
