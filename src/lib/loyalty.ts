import { LoyaltyTier } from './types.js';

export const LOYALTY_WELCOME_POINTS = 50;
export const LOYALTY_DAILY_CHECKIN_POINTS = 10;
export const LOYALTY_PROFILE_BONUS_POINTS = 25;
export const LOYALTY_PKR_PER_BASE_POINT_PAISA = 5000; // Rs. 50 = 1 Base Point
export const LOYALTY_POINT_VALUE_PAISA = 100; // 1 Point = Rs. 1 voucher discount
export const LOYALTY_MIN_REDEEM_POINTS = 50;

export interface LoyaltyTierInfo {
  tier: LoyaltyTier;
  multiplier: number;
  minLifetimePoints: number;
  nextTier: LoyaltyTier | null;
  nextTierMinPoints: number | null;
  pointsToNextTier: number;
  progressPercent: number;
}

export interface LoyaltyRewardOption {
  id: string;
  title: string;
  pointsCost: number;
  discountPaisa: number;
  minOrderPaisa: number;
}

export const LOYALTY_REWARD_OPTIONS: LoyaltyRewardOption[] = [
  {
    id: 'rew_50',
    title: 'Rs. 50 Grocery Voucher',
    pointsCost: 50,
    discountPaisa: 5000,
    minOrderPaisa: 30000,
  },
  {
    id: 'rew_100',
    title: 'Rs. 100 Rashan Voucher',
    pointsCost: 100,
    discountPaisa: 10000,
    minOrderPaisa: 60000,
  },
  {
    id: 'rew_250',
    title: 'Rs. 250 Family Basket Voucher',
    pointsCost: 250,
    discountPaisa: 25000,
    minOrderPaisa: 150000,
  },
  {
    id: 'rew_500',
    title: 'Rs. 500 Monthly Rashan Voucher',
    pointsCost: 500,
    discountPaisa: 50000,
    minOrderPaisa: 250000,
  },
];

export function getLoyaltyTierInfo(lifetimeEarned: number): LoyaltyTierInfo {
  const safePoints = Math.max(0, Math.floor(lifetimeEarned));

  if (safePoints >= 1500) {
    return {
      tier: 'Platinum',
      multiplier: 1.5,
      minLifetimePoints: 1500,
      nextTier: null,
      nextTierMinPoints: null,
      pointsToNextTier: 0,
      progressPercent: 100,
    };
  }

  if (safePoints >= 500) {
    const span = 1500 - 500;
    const progress = Math.min(100, Math.round(((safePoints - 500) / span) * 100));
    return {
      tier: 'Gold',
      multiplier: 1.25,
      minLifetimePoints: 500,
      nextTier: 'Platinum',
      nextTierMinPoints: 1500,
      pointsToNextTier: 1500 - safePoints,
      progressPercent: progress,
    };
  }

  const progress = Math.min(100, Math.round((safePoints / 500) * 100));
  return {
    tier: 'Silver',
    multiplier: 1,
    minLifetimePoints: 0,
    nextTier: 'Gold',
    nextTierMinPoints: 500,
    pointsToNextTier: 500 - safePoints,
    progressPercent: progress,
  };
}

export function calculateOrderPointsEarned(
  eligibleSubtotalAfterDiscountPaisa: number,
  lifetimeEarned: number
): number {
  if (!Number.isFinite(eligibleSubtotalAfterDiscountPaisa) || eligibleSubtotalAfterDiscountPaisa <= 0) {
    return 0;
  }
  const basePoints = Math.floor(
    eligibleSubtotalAfterDiscountPaisa / LOYALTY_PKR_PER_BASE_POINT_PAISA
  );
  if (basePoints <= 0) return 0;
  const { multiplier } = getLoyaltyTierInfo(lifetimeEarned);
  return Math.max(basePoints, Math.round(basePoints * multiplier));
}

export function validatePointsRedemption(
  currentBalance: number,
  requestedPoints: number
): { ok: true; points: number; discountPaisa: number; minOrderPaisa: number } | { ok: false; error: string } {
  if (!Number.isInteger(requestedPoints) || requestedPoints <= 0) {
    return { ok: false, error: 'Enter a valid whole number of loyalty points.' };
  }
  if (requestedPoints < LOYALTY_MIN_REDEEM_POINTS) {
    return {
      ok: false,
      error: `Minimum redemption is ${LOYALTY_MIN_REDEEM_POINTS} points.`,
    };
  }
  if (requestedPoints > currentBalance) {
    return {
      ok: false,
      error: `You only have ${currentBalance} points available to redeem.`,
    };
  }

  const preset = LOYALTY_REWARD_OPTIONS.find((r) => r.pointsCost === requestedPoints);
  const discountPaisa = preset
    ? preset.discountPaisa
    : requestedPoints * LOYALTY_POINT_VALUE_PAISA;
  const minOrderPaisa = preset
    ? preset.minOrderPaisa
    : Math.max(30000, discountPaisa * 5);

  return {
    ok: true,
    points: requestedPoints,
    discountPaisa,
    minOrderPaisa,
  };
}
