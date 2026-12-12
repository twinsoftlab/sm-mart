import React from 'react';
import {
  Award,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Gift,
  History,
  ShoppingBag,
  Sparkles,
  Ticket,
} from 'lucide-react';
import { formatPkr } from '../lib/commerce';
import {
  getLoyaltyTierInfo,
  LOYALTY_DAILY_CHECKIN_POINTS,
  LOYALTY_MIN_REDEEM_POINTS,
  LOYALTY_POINT_VALUE_PAISA,
  LOYALTY_PROFILE_BONUS_POINTS,
  LOYALTY_REWARD_OPTIONS,
} from '../lib/loyalty';
import { useSmMartStore } from '../lib/storeSync';
import { Coupon, LoyaltyVoucher } from '../lib/types';

export function LoyaltyModule({ onNavigate }: { onNavigate: (path: string) => void }) {
  const {
    sessionUser,
    authToken,
    loyaltyAccount,
    loyaltyLoading,
    fetchLoyalty,
    claimLoyaltyAction,
    redeemLoyaltyPoints,
    setAppliedCoupon,
    cart,
    coupons,
    selectedAreaId,
  } = useSmMartStore();

  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [customPointsInput, setCustomPointsInput] = React.useState('50');
  const [bonusWhatsapp, setBonusWhatsapp] = React.useState(sessionUser?.whatsapp || '');
  const [copiedVoucherId, setCopiedVoucherId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (sessionUser?.whatsapp && !bonusWhatsapp) {
      setBonusWhatsapp(sessionUser.whatsapp);
    }
  }, [sessionUser?.whatsapp, bonusWhatsapp]);

  React.useEffect(() => {
    if (authToken && !loyaltyAccount && !loyaltyLoading) {
      void fetchLoyalty();
    }
  }, [authToken, loyaltyAccount, loyaltyLoading, fetchLoyalty]);

  if (!sessionUser) return null;

  const todayIso = new Date().toISOString().slice(0, 10);
  const balance = loyaltyAccount?.pointsBalance ?? 0;
  const lifetimeEarned = loyaltyAccount?.lifetimeEarned ?? 0;
  const lifetimeRedeemed = loyaltyAccount?.lifetimeRedeemed ?? 0;
  const checkedInToday = loyaltyAccount?.lastCheckInDate === todayIso;
  const profileBonusClaimed = loyaltyAccount?.profileBonusClaimed ?? false;
  const vouchers = loyaltyAccount?.vouchers ?? [];
  const transactions = loyaltyAccount?.transactions ?? [];
  const tierInfo = getLoyaltyTierInfo(lifetimeEarned);
  const balanceValuePaisa = balance * LOYALTY_POINT_VALUE_PAISA;

  const parsedCustomPoints = Number.parseInt(customPointsInput, 10);
  const customPreviewPaisa =
    Number.isInteger(parsedCustomPoints) && parsedCustomPoints >= LOYALTY_MIN_REDEEM_POINTS
      ? parsedCustomPoints * LOYALTY_POINT_VALUE_PAISA
      : 0;

  const handleDailyCheckIn = async () => {
    setBusyAction('daily_checkin');
    setFeedback(null);
    const res = await claimLoyaltyAction('daily_checkin');
    setBusyAction(null);
    if (res.ok) {
      setFeedback({ type: 'success', text: res.message || 'Daily check-in points added.' });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Could not claim check-in points.' });
    }
  };

  const handleProfileBonus = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBusyAction('profile_bonus');
    setFeedback(null);
    const res = await claimLoyaltyAction('profile_bonus', {
      whatsapp: bonusWhatsapp.trim() || sessionUser.whatsapp || '',
      preferredAreaId: selectedAreaId,
    });
    setBusyAction(null);
    if (res.ok) {
      setFeedback({ type: 'success', text: res.message || 'Profile bonus claimed.' });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Could not claim profile bonus.' });
    }
  };

  const handleRedeem = async (points: number, title?: string, actionKey = 'custom') => {
    setBusyAction(actionKey);
    setFeedback(null);
    const res = await redeemLoyaltyPoints(points, title);
    setBusyAction(null);
    if (res.ok && res.voucher) {
      setFeedback({
        type: 'success',
        text: `Redeemed ${points} points. Voucher ${res.voucher.code} (${formatPkr(res.voucher.discountPaisa)} off) is ready below.`,
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Redemption failed.' });
    }
  };

  const handleCopyCode = async (voucher: LoyaltyVoucher) => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(voucher.code);
      }
      setCopiedVoucherId(voucher.id);
      setTimeout(() => setCopiedVoucherId(null), 2000);
    } catch {
      setFeedback({ type: 'success', text: `Voucher code: ${voucher.code}` });
    }
  };

  const handleApplyVoucherToCart = (voucher: LoyaltyVoucher) => {
    const existing = coupons.find((c) => c.code.toUpperCase() === voucher.code.toUpperCase());
    const couponToApply: Coupon = existing || {
      id: voucher.id,
      code: voucher.code,
      discountType: 'fixed',
      value: voucher.discountPaisa,
      minOrderPaisa: voucher.minOrderPaisa,
      isActive: true,
    };
    setAppliedCoupon(couponToApply);
    if (cart.length > 0) {
      onNavigate('/cart');
    } else {
      setFeedback({
        type: 'success',
        text: `Voucher ${voucher.code} applied to your session. Add groceries totaling ${formatPkr(voucher.minOrderPaisa)}+ to use it at checkout.`,
      });
    }
  };

  return (
    <section aria-labelledby="loyalty-module-heading" className="space-y-6">
      {/* Header & Balance Summary Card */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="sm-brand-gradient px-6 py-5 text-white flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/85 flex items-center gap-1.5">
              <Award className="w-4 h-4" />
              <span>SM MART Loyalty Rewards</span>
            </p>
            <h2 id="loyalty-module-heading" className="mt-1 text-2xl sm:text-3xl font-bold font-display">
              Earn &amp; Redeem Points
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-white/90">
              {tierInfo.tier} Member · {tierInfo.multiplier}x Order Earn Rate · 1 Point = Rs. 1 Voucher Value
            </p>
          </div>

          <div className="rounded-xl bg-black/20 backdrop-blur-xs px-5 py-3.5 text-right border border-white/15">
            <p className="text-xs text-white/85">Available Balance</p>
            <p
              data-testid="loyalty-points-balance"
              className="text-3xl font-bold font-mono tabular-nums leading-tight"
            >
              {loyaltyLoading && !loyaltyAccount ? '...' : balance} <span className="text-sm font-sans font-semibold">pts</span>
            </p>
            <p className="text-xs text-white/90 font-mono tabular-nums">
              Worth {formatPkr(balanceValuePaisa)}
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Metrics Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Current Membership Tier</p>
              <p className="mt-1 text-lg font-bold text-zinc-900 dark:text-zinc-50">
                {tierInfo.tier} ({tierInfo.multiplier}x)
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Lifetime Earned</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#468619] dark:text-[#9FD35B]">
                +{lifetimeEarned} pts
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Redeemed</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#0B7FA3] dark:text-[#44C4E8]">
                {lifetimeRedeemed} pts
              </p>
            </div>
          </div>

          {/* Tier Progress */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                {tierInfo.nextTier
                  ? `Progress to ${tierInfo.nextTier} Tier (${tierInfo.nextTier === 'Gold' ? '1.25x' : '1.5x'} earn rate)`
                  : 'Highest Tier Unlocked — Platinum 1.5x Rewards'}
              </span>
              <span className="font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                {tierInfo.nextTier
                  ? `${tierInfo.pointsToNextTier} pts remaining`
                  : `${lifetimeEarned} lifetime pts`}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full sm-brand-gradient transition-all duration-300"
                style={{ width: `${tierInfo.progressPercent}%` }}
              />
            </div>
          </div>

          {!authToken && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              Syncing your SM MART loyalty session. If your points do not load within a moment, sign in again to refresh your server token.
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`p-3.5 rounded-xl border text-xs font-medium ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>
      </div>

      {/* Ways to Earn Points */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#468619] dark:text-[#9FD35B]" />
          <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Ways to Earn Points
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 1. Daily Store Check-In */}
          <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <CalendarCheck2 className="w-5 h-5 text-[#0B7FA3] dark:text-[#44C4E8]" />
                <span className="font-mono font-bold text-xs text-[#468619] dark:text-[#9FD35B]">
                  +{LOYALTY_DAILY_CHECKIN_POINTS} PTS / DAY
                </span>
              </div>
              <h4 className="mt-2 font-bold text-sm text-zinc-900 dark:text-zinc-100">
                Daily Store Check-In
              </h4>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Visit your SM MART profile once each day to collect fresh bonus points.
              </p>
            </div>
            <button
              type="button"
              disabled={checkedInToday || !authToken || busyAction === 'daily_checkin'}
              onClick={handleDailyCheckIn}
              className="w-full h-10 px-4 rounded-lg sm-brand-gradient disabled:opacity-55 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {checkedInToday ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Checked In Today</span>
                </>
              ) : busyAction === 'daily_checkin' ? (
                <span>Claiming...</span>
              ) : (
                <span>Claim Daily +{LOYALTY_DAILY_CHECKIN_POINTS} Pts</span>
              )}
            </button>
          </div>

          {/* 2. Profile & WhatsApp Verification Bonus */}
          <form
            onSubmit={handleProfileBonus}
            className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <Coins className="w-5 h-5 text-[#0B7FA3] dark:text-[#44C4E8]" />
                <span className="font-mono font-bold text-xs text-[#468619] dark:text-[#9FD35B]">
                  +{LOYALTY_PROFILE_BONUS_POINTS} PTS ONE-TIME
                </span>
              </div>
              <h4 className="mt-2 font-bold text-sm text-zinc-900 dark:text-zinc-100">
                WhatsApp &amp; Area Bonus
              </h4>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Verify your Haroonabad WhatsApp contact for order updates and instant points.
              </p>
              {!profileBonusClaimed && !sessionUser.whatsapp && (
                <div className="mt-2.5">
                  <label htmlFor="bonus-whatsapp-input" className="block text-[11px] font-semibold mb-1">
                    WhatsApp Number
                  </label>
                  <input
                    id="bonus-whatsapp-input"
                    type="text"
                    required
                    value={bonusWhatsapp}
                    onChange={(e) => setBonusWhatsapp(e.target.value)}
                    placeholder="03XX-XXXXXXX"
                    className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                  />
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={profileBonusClaimed || !authToken || busyAction === 'profile_bonus'}
              className="w-full h-10 px-4 rounded-lg border border-[#0B7FA3] text-[#0B7FA3] dark:text-[#44C4E8] hover:bg-cyan-50 dark:hover:bg-cyan-950/40 disabled:opacity-55 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {profileBonusClaimed ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Bonus Claimed</span>
                </>
              ) : busyAction === 'profile_bonus' ? (
                <span>Verifying...</span>
              ) : (
                <span>Claim +{LOYALTY_PROFILE_BONUS_POINTS} Pts Bonus</span>
              )}
            </button>
          </form>

          {/* 3. Grocery Orders Earn Rate */}
          <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <ShoppingBag className="w-5 h-5 text-[#468619] dark:text-[#9FD35B]" />
                <span className="font-mono font-bold text-xs text-[#0B7FA3] dark:text-[#44C4E8]">
                  1 PT / RS. 50
                </span>
              </div>
              <h4 className="mt-2 font-bold text-sm text-zinc-900 dark:text-zinc-100">
                Shop Daily Rashan &amp; Fresh Produce
              </h4>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Every signed-in SM MART order automatically awards {tierInfo.multiplier}x points on your subtotal.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className="w-full h-10 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap hover:opacity-90"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Shop &amp; Earn Points</span>
            </button>
          </div>
        </div>
      </div>

      {/* Redeem Points Section */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gift className="w-5 h-5 text-[#0B7FA3] dark:text-[#44C4E8]" />
            <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
              Redeem Points for Checkout Vouchers
            </h3>
          </div>
          <span className="text-xs text-zinc-500 font-mono tabular-nums">
            Minimum {LOYALTY_MIN_REDEEM_POINTS} pts per voucher
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {LOYALTY_REWARD_OPTIONS.map((opt) => {
            const canAfford = balance >= opt.pointsCost && Boolean(authToken);
            const actionKey = `preset_${opt.id}`;
            return (
              <div
                key={opt.id}
                className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-mono font-bold text-[#0B7FA3] dark:text-[#44C4E8]">
                    {opt.pointsCost} POINTS
                  </p>
                  <h4 className="mt-1 font-bold text-sm text-zinc-900 dark:text-zinc-100">
                    {opt.title}
                  </h4>
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                    Save {formatPkr(opt.discountPaisa)} · Min order {formatPkr(opt.minOrderPaisa)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!canAfford || busyAction === actionKey}
                  onClick={() => void handleRedeem(opt.pointsCost, opt.title, actionKey)}
                  className="w-full h-9 px-3 rounded-lg sm-brand-gradient disabled:opacity-45 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {busyAction === actionKey ? 'Redeeming...' : `Redeem ${opt.pointsCost} Pts`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Custom Points Redemption */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!Number.isInteger(parsedCustomPoints)) {
              setFeedback({ type: 'error', text: 'Enter a whole number of loyalty points.' });
              return;
            }
            void handleRedeem(parsedCustomPoints, undefined, 'custom_redeem');
          }}
          className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
        >
          <div className="flex-1 space-y-1">
            <label htmlFor="custom-loyalty-points" className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              Custom Points Conversion (1 Point = Rs. 1)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="custom-loyalty-points"
                type="number"
                min={LOYALTY_MIN_REDEEM_POINTS}
                step={1}
                value={customPointsInput}
                onChange={(e) => setCustomPointsInput(e.target.value)}
                className="w-36 h-10 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-sm tabular-nums"
              />
              <span className="text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                {customPreviewPaisa > 0
                  ? `Generates ${formatPkr(customPreviewPaisa)} voucher (min order ${formatPkr(Math.max(30000, customPreviewPaisa * 5))})`
                  : `Enter at least ${LOYALTY_MIN_REDEEM_POINTS} pts`}
              </span>
            </div>
          </div>
          <button
            type="submit"
            disabled={!authToken || balance < LOYALTY_MIN_REDEEM_POINTS || busyAction === 'custom_redeem'}
            className="h-10 px-5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 disabled:opacity-45 text-xs font-semibold whitespace-nowrap"
          >
            {busyAction === 'custom_redeem' ? 'Generating...' : 'Redeem Custom Points'}
          </button>
        </form>
      </div>

      {/* Vouchers Wallet */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Ticket className="w-5 h-5 text-[#468619] dark:text-[#9FD35B]" />
          <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Your Reward Vouchers
          </h3>
        </div>

        {vouchers.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            No vouchers generated yet. Redeem 50 or more points above to create an instant single-use grocery checkout voucher.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {vouchers.map((v) => (
              <div
                key={v.id}
                className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono font-bold text-sm text-zinc-900 dark:text-zinc-100">
                      {v.code}
                    </p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                      {v.title} · Min order {formatPkr(v.minOrderPaisa)}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold uppercase ${
                      v.status === 'active'
                        ? 'text-[#468619] dark:text-[#9FD35B]'
                        : 'text-zinc-400'
                    }`}
                  >
                    {v.status === 'active' ? 'Active' : `Used (${v.usedOrderNumber || 'Order'})`}
                  </span>
                </div>

                {v.status === 'active' && (
                  <div className="flex items-center gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(v)}
                      className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5"
                    >
                      {copiedVoucherId === v.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#468619]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyVoucherToCart(v)}
                      className="h-8 px-3.5 rounded-lg sm-brand-gradient text-white text-xs font-semibold whitespace-nowrap"
                    >
                      Apply to Cart
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Points Activity History */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-[#0B7FA3] dark:text-[#44C4E8]" />
          <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Points Activity History
          </h3>
        </div>

        {transactions.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            No loyalty transactions recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                  <th className="py-2 pr-3 font-semibold">Date</th>
                  <th className="py-2 pr-3 font-semibold">Activity</th>
                  <th className="py-2 pr-3 font-semibold text-right">Points</th>
                  <th className="py-2 font-semibold text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className="border-b border-zinc-100 dark:border-zinc-800/80 last:border-b-0"
                  >
                    <td className="py-2.5 pr-3 text-zinc-500 whitespace-nowrap">
                      {new Date(tx.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 pr-3 text-zinc-800 dark:text-zinc-200">
                      {tx.description}
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                        tx.pointsDelta >= 0
                          ? 'text-[#468619] dark:text-[#9FD35B]'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      {tx.balanceAfter} pts
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
