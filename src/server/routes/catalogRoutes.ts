import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  addNewsletterSubscriber,
  createReview,
  deletePriceDropAlert,
  getBanners,
  getBrands,
  getCategories,
  getCouponByCode,
  getDeliverySlots,
  getPriceDropAlerts,
  getProductById,
  getProducts,
  getPromoAnnouncement,
  getReviews,
  getServiceZones,
  getStoreSettings,
  savePriceDropAlert,
} from '../repositories/catalogRepo.ts';
import { createContactRequest } from '../repositories/userRepo.ts';
import {
  AuthedRequest,
  createScopedToken,
  verifyScopedToken,
} from '../security.ts';
import { resolveGatewayAvailability } from '../../lib/payments.ts';
import { Review, SM_MART_INFO } from '../../lib/types.ts';

export function createCatalogRouter(): Router {
  const router = Router();

  router.get('/bootstrap', async (_req, res, next) => {
    try {
      const [
        categories,
        brands,
        products,
        zones,
        slots,
        settings,
        banners,
        promoAnnouncement,
        reviews,
      ] = await Promise.all([
        getCategories(),
        getBrands(),
        getProducts(false),
        getServiceZones(),
        getDeliverySlots(),
        getStoreSettings(),
        getBanners(),
        getPromoAnnouncement(),
        getReviews(true),
      ]);

      res.json({
        storeInfo: SM_MART_INFO,
        categories,
        brands,
        products,
        zones,
        slots,
        settings,
        banners,
        promoAnnouncement,
        reviews,
        gatewayAvailability: resolveGatewayAvailability(process.env),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/products', async (req, res, next) => {
    try {
      const all = await getProducts(false);
      const q = String(req.query.q || '').trim().toLowerCase();
      const categoryId = String(req.query.categoryId || '').trim();
      const activeOnly = req.query.all !== 'true';
      const filtered = all.filter((p) => {
        if (activeOnly && !p.isActive) return false;
        if (categoryId && p.categoryId !== categoryId) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.description.toLowerCase().includes(q) &&
          !p.sku.toLowerCase().includes(q) &&
          !(p.tags || []).some((t) => t.toLowerCase().includes(q))
        ) {
          return false;
        }
        return true;
      });
      res.json({ products: filtered });
    } catch (err) {
      next(err);
    }
  });

  router.get('/products/:id', async (req, res, next) => {
    try {
      const product = await getProductById(req.params.id, false);
      if (!product || !product.isActive) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      res.json({ product });
    } catch (err) {
      next(err);
    }
  });

  router.get('/categories', async (_req, res, next) => {
    try {
      const categories = await getCategories();
      res.json({ categories });
    } catch (err) {
      next(err);
    }
  });

  router.post('/coupons/validate', async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        code: z.string().trim().min(1, 'Coupon code is required.').max(40),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a valid coupon code.' });
      }
      const coupon = await getCouponByCode(parsed.data.code);
      if (!coupon) {
        return res.status(404).json({ error: 'Coupon code not found.' });
      }
      if (!coupon.isActive) {
        return res.status(400).json({ error: 'This coupon or reward voucher has already been used.' });
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      if (coupon.expiresAt && coupon.expiresAt < todayIso) {
        return res.status(400).json({ error: 'This coupon has expired.' });
      }
      if (coupon.ownerUserId && coupon.ownerUserId !== req.session?.userId) {
        return res.status(403).json({
          error: 'Sign in with the customer account that earned this loyalty voucher.',
        });
      }
      const { ownerUserId: _omit, ...publicCoupon } = coupon;
      res.json({ coupon: publicCoupon });
    } catch (err) {
      next(err);
    }
  });

  router.post('/newsletter', async (req, res, next) => {
    try {
      const schema = z.object({
        email: z.string().trim().email('Please enter a valid email address.').max(180),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      await addNewsletterSubscriber(parsed.data.email);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/contact', async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        name: z.string().trim().min(2, 'Name is required.').max(120),
        whatsapp: z
          .string()
          .trim()
          .min(7, 'Valid WhatsApp number is required.')
          .max(30)
          .refine((v) => v.replace(/\D/g, '').length >= 7, 'Valid WhatsApp number is required.'),
        email: z.string().trim().email('Invalid email address.').max(180).optional().or(z.literal('')),
        subject: z.string().trim().min(2, 'Subject is required.').max(160),
        message: z.string().trim().min(5, 'Message must be at least 5 characters.').max(1500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Please complete all required contact fields.',
        });
      }
      const requestRecord = await createContactRequest({
        userId: req.session?.userId,
        name: parsed.data.name,
        whatsapp: parsed.data.whatsapp,
        email: parsed.data.email || '',
        subject: parsed.data.subject,
        message: parsed.data.message,
      });
      res.status(201).json({
        ok: true,
        request: requestRecord,
        message:
          'Your message has been received by SM MART Haroonabad. Our team will follow up on WhatsApp (0334-8472472).',
      });
    } catch (err) {
      next(err);
    }
  });

  const priceAlertSubscribeSchema = z.object({
    productId: z.string().trim().min(1, 'Product ID is required.').max(128),
    email: z.string().trim().email('Please enter a valid email address.').max(180),
  });

  const priceAlertUnsubscribeSchema = priceAlertSubscribeSchema.extend({
    unsubscribeToken: z.string().max(128).optional(),
  });

  router.post('/price-alerts', async (req, res, next) => {
    try {
      const parsed = priceAlertSubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Please enter a valid email address.',
        });
      }
      const product = await getProductById(parsed.data.productId, false);
      if (!product || !product.isActive) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      const result = await savePriceDropAlert(product, parsed.data.email);
      const unsubscribeToken = createScopedToken(
        'price_alert',
        `${product.id}:${result.alert.email}`
      );
      res.status(result.alreadySubscribed ? 200 : 201).json({
        ok: true,
        alreadySubscribed: result.alreadySubscribed,
        unsubscribeToken,
        alert: {
          id: result.alert.id,
          productId: result.alert.productId,
          productName: result.alert.productName,
          subscribedPricePaisa: result.alert.subscribedPricePaisa,
          status: result.alert.status,
          createdAt: result.alert.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/price-alerts/unsubscribe', async (req: AuthedRequest, res, next) => {
    try {
      const parsed = priceAlertUnsubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid unsubscribe request.',
        });
      }
      const emailLower = parsed.data.email.toLowerCase();
      const isSessionOwner =
        req.session?.email?.toLowerCase() === emailLower ||
        req.session?.role === 'super_admin';
      const hasValidToken = verifyScopedToken(
        'price_alert',
        `${parsed.data.productId}:${emailLower}`,
        parsed.data.unsubscribeToken
      );
      if (!isSessionOwner && !hasValidToken) {
        return res.status(403).json({
          error: 'Sign in with this email or use the same session to remove a price-drop alert.',
        });
      }
      const removed = await deletePriceDropAlert(parsed.data.productId, parsed.data.email);
      res.json({ ok: true, removed });
    } catch (err) {
      next(err);
    }
  });

  router.get('/price-alerts/mine', async (req: AuthedRequest, res, next) => {
    try {
      if (!req.session?.email) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const emailLower = req.session.email.toLowerCase();
      const all = await getPriceDropAlerts();
      const mine = all
        .filter((a) => a.email === emailLower)
        .map((a) => ({
          ...a,
          unsubscribeToken: createScopedToken('price_alert', `${a.productId}:${a.email}`),
        }));
      res.json({ alerts: mine });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reviews', async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        authorName: z.string().trim().min(1, 'Author name is required.').max(80),
        rating: z.coerce.number().int().min(1).max(5).optional().default(5),
        comment: z.string().trim().min(3, 'Review comment must be at least 3 characters.').max(600),
        productId: z.string().trim().max(128).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Author name and review comment are required.',
        });
      }
      if (parsed.data.productId) {
        const prod = await getProductById(parsed.data.productId, false);
        if (!prod) {
          return res.status(400).json({ error: 'Referenced product does not exist.' });
        }
      }
      const review: Review = {
        id: `rev_${crypto.randomUUID().slice(0, 8)}`,
        userId: req.session?.userId || 'guest',
        authorName: parsed.data.authorName,
        productId: parsed.data.productId,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
        isApproved: false,
        createdAt: new Date().toISOString(),
      };
      await createReview(review);
      res.status(201).json({
        review,
        message: 'Review submitted and awaiting SM MART moderation approval.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
