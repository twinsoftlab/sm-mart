import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { dbQuery } from '../db.ts';
import { getServiceZones } from '../repositories/catalogRepo.ts';
import {
  claimDailyCheckinAction,
  claimProfileBonusAction,
  deleteCustomerAddress,
  findUserById,
  getCustomerAddresses,
  getCustomerNotifications,
  getCustomerWishlistIds,
  getOrCreateLoyaltyAccount,
  markCustomerNotificationRead,
  redeemPointsForVoucher,
  toggleCustomerWishlist,
  updateUserProfileRecord,
  upsertCustomerAddress,
} from '../repositories/userRepo.ts';
import {
  AuthedRequest,
  requireAuth,
  setSessionCookie,
  signToken,
} from '../security.ts';

export function createLoyaltyAndAccountRouter(): {
  loyaltyRouter: Router;
  accountRouter: Router;
} {
  const loyaltyRouter = Router();
  const accountRouter = Router();

  loyaltyRouter.get('/me', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const session = req.session!;
      const [loyalty, storedUser, zones] = await Promise.all([
        getOrCreateLoyaltyAccount(session.userId),
        findUserById(session.userId),
        getServiceZones(),
      ]);
      res.json({
        loyalty,
        profile: {
          id: session.userId,
          name: storedUser?.name || session.name,
          email: storedUser?.email || session.email,
          whatsapp: storedUser?.whatsapp || '',
          preferredAreaId: loyalty.preferredAreaId || zones[0]?.id || '',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  loyaltyRouter.post('/profile', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        name: z.string().trim().min(2).max(120),
        whatsapp: z.string().trim().max(30).optional().default(''),
        preferredAreaId: z.string().max(128).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a valid full name (at least 2 characters).' });
      }
      const session = req.session!;

      if (parsed.data.preferredAreaId) {
        const zones = await getServiceZones();
        const validZone = zones.find((z) => z.id === parsed.data.preferredAreaId);
        if (!validZone) {
          return res.status(400).json({ error: 'Selected Haroonabad area is invalid.' });
        }
        await dbQuery(
          'UPDATE loyalty_accounts SET preferred_area_id = $2, updated_at = NOW() WHERE user_id = $1',
          [session.userId, validZone.id]
        );
      }

      const updatedUser = await updateUserProfileRecord(
        session.userId,
        parsed.data.name,
        parsed.data.whatsapp
      );
      const loyalty = await getOrCreateLoyaltyAccount(
        session.userId,
        parsed.data.preferredAreaId
      );

      const updatedToken = signToken({
        userId: session.userId,
        email: session.email,
        name: parsed.data.name,
        role: session.role,
      });
      setSessionCookie(req, res, updatedToken);

      res.json({
        token: updatedToken,
        loyalty,
        user: {
          id: session.userId,
          name: parsed.data.name,
          email: session.email,
          whatsapp: updatedUser?.whatsapp || parsed.data.whatsapp || '',
          role: session.role,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  loyaltyRouter.post('/earn-action', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        action: z.enum(['daily_checkin', 'profile_bonus']),
        whatsapp: z.string().trim().max(30).optional(),
        preferredAreaId: z.string().max(128).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid loyalty earn action.' });
      }
      const session = req.session!;

      if (parsed.data.action === 'daily_checkin') {
        const result = await claimDailyCheckinAction(session.userId);
        if (!result.ok) {
          return res.status(result.status).json({ error: result.error });
        }
        return res.json(result);
      }

      const result = await claimProfileBonusAction(
        session.userId,
        parsed.data.whatsapp,
        parsed.data.preferredAreaId
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (err) {
      next(err);
    }
  });

  loyaltyRouter.post('/redeem', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        points: z.number().int().positive().max(100000),
        rewardTitle: z.string().trim().max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a valid whole number of loyalty points.' });
      }
      const result = await redeemPointsForVoucher(
        req.session!.userId,
        parsed.data.points,
        parsed.data.rewardTitle
      );
      if (result.ok === false) {
        return res.status(400).json({ error: result.error });
      }
      res.status(201).json({
        loyalty: result.loyalty,
        voucher: result.voucher,
        coupon: result.coupon,
      });
    } catch (err) {
      next(err);
    }
  });

  // Customer Account Data Routes (Replacing legacy users/{uid}/addresses, wishlist, notifications)
  accountRouter.get('/sync', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const userId = req.session!.userId;
      const [addresses, wishlistIds, notifications] = await Promise.all([
        getCustomerAddresses(userId),
        getCustomerWishlistIds(userId),
        getCustomerNotifications(userId),
      ]);
      res.json({ addresses, wishlistIds, notifications });
    } catch (err) {
      next(err);
    }
  });

  accountRouter.post('/addresses', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        id: z.string().trim().max(128).optional(),
        label: z.string().trim().min(1).max(60).default('Home'),
        recipientName: z.string().trim().min(2).max(120),
        whatsapp: z.string().trim().min(7).max(30),
        city: z.string().trim().max(80).default('Haroonabad'),
        areaId: z.string().trim().min(1).max(128),
        fullAddress: z.string().trim().min(5).max(400),
        landmark: z.string().trim().max(200).optional(),
        isDefault: z.boolean().optional().default(false),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please complete all address fields.' });
      }
      const addresses = await upsertCustomerAddress(req.session!.userId, {
        ...parsed.data,
        id: parsed.data.id || `addr_${crypto.randomUUID().slice(0, 8)}`,
      });
      res.json({ addresses });
    } catch (err) {
      next(err);
    }
  });

  accountRouter.delete('/addresses/:id', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const addresses = await deleteCustomerAddress(req.session!.userId, req.params.id);
      res.json({ addresses });
    } catch (err) {
      next(err);
    }
  });

  accountRouter.post('/wishlist/toggle', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({ productId: z.string().trim().min(1).max(128) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Product ID required.' });
      }
      const wishlistIds = await toggleCustomerWishlist(req.session!.userId, parsed.data.productId);
      res.json({ wishlistIds });
    } catch (err) {
      next(err);
    }
  });

  accountRouter.post(
    '/notifications/:id/read',
    requireAuth,
    async (req: AuthedRequest, res, next) => {
      try {
        await markCustomerNotificationRead(req.session!.userId, req.params.id);
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  return { loyaltyRouter, accountRouter };
}
