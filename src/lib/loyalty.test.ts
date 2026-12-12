import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderPointsEarned,
  getLoyaltyTierInfo,
  LOYALTY_MIN_REDEEM_POINTS,
  validatePointsRedemption,
} from './loyalty';

test('loyalty tier classification and progress scale accurately across Silver, Gold, and Platinum', () => {
  const silver = getLoyaltyTierInfo(150);
  assert.equal(silver.tier, 'Silver');
  assert.equal(silver.multiplier, 1);
  assert.equal(silver.nextTier, 'Gold');
  assert.equal(silver.pointsToNextTier, 350);
  assert.equal(silver.progressPercent, 30);

  const gold = getLoyaltyTierInfo(1000);
  assert.equal(gold.tier, 'Gold');
  assert.equal(gold.multiplier, 1.25);
  assert.equal(gold.nextTier, 'Platinum');
  assert.equal(gold.pointsToNextTier, 500);
  assert.equal(gold.progressPercent, 50);

  const platinum = getLoyaltyTierInfo(2200);
  assert.equal(platinum.tier, 'Platinum');
  assert.equal(platinum.multiplier, 1.5);
  assert.equal(platinum.nextTier, null);
  assert.equal(platinum.progressPercent, 100);
});

test('order points earning applies Rs. 50 per base point and tier multipliers', () => {
  // Rs. 1,000 = 100000 paisa -> 20 base points
  assert.equal(calculateOrderPointsEarned(100000, 100), 20); // Silver 1x
  assert.equal(calculateOrderPointsEarned(100000, 600), 25); // Gold 1.25x
  assert.equal(calculateOrderPointsEarned(100000, 1600), 30); // Platinum 1.5x

  // Small order under Rs. 50 earns 0 points
  assert.equal(calculateOrderPointsEarned(4500, 100), 0);
  assert.equal(calculateOrderPointsEarned(0, 100), 0);
});

test('loyalty point redemption enforces minimum threshold, balance check, and integer bounds', () => {
  const tooLow = validatePointsRedemption(100, LOYALTY_MIN_REDEEM_POINTS - 10);
  assert.equal(tooLow.ok, false);

  const insufficient = validatePointsRedemption(40, 50);
  assert.equal(insufficient.ok, false);

  const fractional = validatePointsRedemption(100, 55.5);
  assert.equal(fractional.ok, false);

  const presetValid = validatePointsRedemption(120, 100);
  assert.equal(presetValid.ok, true);
  if (presetValid.ok) {
    assert.equal(presetValid.discountPaisa, 10000);
    assert.equal(presetValid.minOrderPaisa, 60000);
  }

  const customValid = validatePointsRedemption(200, 75);
  assert.equal(customValid.ok, true);
  if (customValid.ok) {
    assert.equal(customValid.points, 75);
    assert.equal(customValid.discountPaisa, 7500);
    assert.equal(customValid.minOrderPaisa, 37500);
  }
});
