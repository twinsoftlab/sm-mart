import { Router } from 'express';
import { z } from 'zod';
import {
  applyCustomerOrderAction,
  getOrderByNumber,
  getOrdersForUser,
  placeOrderTransactional,
} from '../repositories/orderRepo.ts';
import { clearPersistentCart } from '../repositories/cartRepo.ts';
import {
  AuthedRequest,
  createScopedToken,
  parseCookies,
  requireAuth,
  verifyScopedToken,
} from '../security.ts';
import { resolveGatewayAvailability } from '../../lib/payments.ts';
import {
  isValidOrderNumberFormat,
  normalizeOrderNumberInput,
  toPublicOrderTracking,
} from '../../lib/tracking.ts';
import { PaymentMethod, SM_MART_INFO } from '../../lib/types.ts';

function normalizePhoneDigits(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
}

export function createOrderRouter(): Router {
  const router = Router();

  router.post('/', async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        customerName: z.string().trim().min(2).max(120),
        whatsapp: z
          .string()
          .trim()
          .min(7)
          .max(30)
          .refine((v) => v.replace(/\D/g, '').length >= 7, 'Valid WhatsApp number required.'),
        email: z.string().email().optional().or(z.literal('')),
        city: z.string().trim().min(2).max(80),
        areaId: z.string().trim().min(1).max(128),
        fullAddress: z.string().trim().min(5).max(400),
        deliveryInstructions: z.string().max(400).optional().default(''),
        deliveryDate: z.string().min(8).max(20),
        deliverySlotId: z.string().min(1).max(128),
        paymentMethod: z.enum(['cod', 'bank_transfer', 'jazzcash', 'easypaisa', 'safepay']),
        couponCode: z.string().max(40).optional(),
        orderSource: z.enum(['storefront', 'whatsapp']).optional().default('storefront'),
        items: z
          .array(
            z.object({
              productId: z.string().min(1),
              variantId: z.string().optional(),
              variantLabel: z.string().min(1),
              unitPricePaisa: z.number().int().positive(),
              quantity: z.number().positive(),
              estimatedWeightGrams: z.number().positive().optional(),
            })
          )
          .min(1)
          .max(100),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please check all required delivery and cart fields.' });
      }

      const result = await placeOrderTransactional({
        sessionUserId: req.session?.userId,
        sessionUserName: req.session?.name,
        customerName: parsed.data.customerName,
        whatsapp: parsed.data.whatsapp,
        email: parsed.data.email || '',
        city: parsed.data.city,
        areaId: parsed.data.areaId,
        fullAddress: parsed.data.fullAddress,
        deliveryInstructions: parsed.data.deliveryInstructions,
        deliveryDate: parsed.data.deliveryDate,
        deliverySlotId: parsed.data.deliverySlotId,
        paymentMethod: parsed.data.paymentMethod as PaymentMethod,
        couponCode: parsed.data.couponCode,
        orderSource: parsed.data.orderSource,
        items: parsed.data.items,
        gateways: resolveGatewayAvailability(process.env),
      });

      if (result.ok === false) {
        return res.status(result.status).json({ error: result.error });
      }

      // Clear persistent shopping cart after order placement
      const cookies = parseCookies(req.headers.cookie);
      const guestToken = cookies['smmart_cart_id'];
      if (req.session?.userId || guestToken) {
        void clearPersistentCart({
          userId: req.session?.userId,
          guestToken: req.session?.userId ? undefined : guestToken,
        }).catch(() => {});
      }

      const actionToken = createScopedToken('order_action', result.order.orderNumber);
      res.status(201).json({
        order: result.order,
        loyalty: result.loyalty,
        actionToken,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/track/:orderNumber', async (req, res, next) => {
    try {
      const num = normalizeOrderNumberInput(String(req.params.orderNumber || ''));
      if (!isValidOrderNumberFormat(num)) {
        return res.status(400).json({
          error: 'Enter a valid SM MART Order ID format (e.g. SMM-2026-000001).',
        });
      }
      const order = await getOrderByNumber(num);
      if (!order) {
        return res.status(404).json({
          error: `Order ${num} was not found. Double-check your confirmation or message SM MART on WhatsApp (${SM_MART_INFO.whatsappDisplay}).`,
        });
      }
      res.json({ tracking: toPublicOrderTracking(order) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/mine', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const orders = await getOrdersForUser(req.session!.userId, req.session!.email);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:orderNumber/customer-action', async (req: AuthedRequest, res, next) => {
    try {
      const num = normalizeOrderNumberInput(String(req.params.orderNumber || ''));
      if (!isValidOrderNumberFormat(num)) {
        return res.status(400).json({ error: 'Invalid SM MART Order ID format.' });
      }
      const order = await getOrderByNumber(num);
      if (!order) return res.status(404).json({ error: 'Order not found.' });

      const actionSchema = z.object({
        action: z.enum(['request_cancel', 'approve_price_change', 'request_return']),
        reason: z.string().trim().max(300).optional(),
        actionToken: z.string().max(128).optional(),
        whatsapp: z.string().trim().max(30).optional(),
      });
      const parsed = actionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid customer order action.' });
      }

      const isOwner = Boolean(
        req.session &&
          (req.session.userId === order.userId ||
            (req.session.email &&
              order.email &&
              req.session.email.toLowerCase() === order.email.toLowerCase()))
      );
      const isStaffActor = Boolean(req.session && req.session.role !== 'customer');
      const hasActionToken = verifyScopedToken(
        'order_action',
        order.orderNumber,
        parsed.data.actionToken
      );
      const providedDigits = normalizePhoneDigits(parsed.data.whatsapp);
      const orderDigits = normalizePhoneDigits(order.whatsapp);
      const hasMatchingWhatsapp =
        providedDigits.length >= 7 &&
        orderDigits.length >= 7 &&
        providedDigits === orderDigits;

      if (!isOwner && !isStaffActor && !hasActionToken && !hasMatchingWhatsapp) {
        return res.status(403).json({
          error: 'Verify the WhatsApp number used on this order or sign in to modify it.',
        });
      }

      const updated = await applyCustomerOrderAction({
        order,
        action: parsed.data.action,
        reason: parsed.data.reason,
      });

      res.json({
        tracking: toPublicOrderTracking(updated),
        ...(isOwner ? { order: updated } : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
