import crypto from 'node:crypto';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import {
  clearPersistentCart,
  getCartItems,
  replaceCartItems,
} from '../repositories/cartRepo.ts';
import { getProducts } from '../repositories/catalogRepo.ts';
import { AuthedRequest, parseCookies } from '../security.ts';
import { CartItem } from '../../lib/types.ts';

const GUEST_CART_COOKIE = 'smmart_cart_id';

function resolveCartOwner(req: AuthedRequest, res: Response, createGuestIfMissing = false) {
  if (req.session?.userId) {
    return { userId: req.session.userId };
  }
  const cookies = parseCookies(req.headers.cookie);
  let guestToken = cookies[GUEST_CART_COOKIE];
  if (!guestToken && createGuestIfMissing) {
    guestToken = `gc_${crypto.randomUUID()}`;
    const isHttps =
      req.secure ||
      req.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' ||
      process.env.NODE_ENV === 'production';
    res.cookie(GUEST_CART_COOKIE, guestToken, {
      httpOnly: true,
      secure: Boolean(isHttps),
      sameSite: 'lax',
      path: '/',
      maxAge: 1000 * 60 * 60 * 24 * 30,
    });
  }
  return guestToken ? { guestToken } : null;
}

export function createCartRouter(): Router {
  const router = Router();

  router.get('/', async (req: AuthedRequest, res, next) => {
    try {
      const owner = resolveCartOwner(req, res, false);
      if (!owner) {
        return res.json({ items: [], couponCode: null });
      }
      const cart = await getCartItems(owner);
      res.json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.put('/', async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        items: z
          .array(
            z.object({
              id: z.string().min(1).max(160),
              productId: z.string().min(1).max(128),
              variantId: z.string().max(128).optional(),
              variantLabel: z.string().min(1).max(120),
              unitPricePaisa: z.number().int().positive(),
              quantity: z.number().positive(),
              estimatedWeightGrams: z.number().int().positive().optional(),
            })
          )
          .max(100),
        couponCode: z.string().max(40).nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid cart payload.' });
      }

      const owner = resolveCartOwner(req, res, true)!;
      const products = await getProducts(false);
      const prodMap = new Map(products.map((p) => [p.id, p]));

      const sanitizedItems: CartItem[] = [];
      for (const item of parsed.data.items) {
        const prod = prodMap.get(item.productId);
        if (!prod || !prod.isActive) continue;
        const variant = prod.variants.find((v) => v.id === item.variantId);
        let serverPrice = variant
          ? variant.discountPricePaisa ?? variant.pricePaisa
          : prod.discountPricePaisa ?? prod.sellingPricePaisa;
        if (item.estimatedWeightGrams && prod.productType === 'weight_based' && !variant) {
          const base = prod.discountPricePaisa ?? prod.sellingPricePaisa;
          serverPrice = Math.round((base * item.estimatedWeightGrams) / 1000);
        }
        sanitizedItems.push({
          id: item.id,
          productId: prod.id,
          productName: prod.name,
          productSlug: prod.slug,
          sku: prod.sku,
          imageUrl: prod.images[0],
          categoryId: prod.categoryId,
          unit: prod.unit,
          productType: prod.productType,
          variantId: item.variantId,
          variantLabel: item.variantLabel,
          unitPricePaisa: serverPrice,
          quantity: item.quantity,
          estimatedWeightGrams: item.estimatedWeightGrams,
        });
      }

      const saved = await replaceCartItems(owner, sanitizedItems, parsed.data.couponCode ?? null);
      res.json({ items: saved });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/', async (req: AuthedRequest, res, next) => {
    try {
      const owner = resolveCartOwner(req, res, false);
      if (owner) {
        await clearPersistentCart(owner);
      }
      res.json({ ok: true, items: [] });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
