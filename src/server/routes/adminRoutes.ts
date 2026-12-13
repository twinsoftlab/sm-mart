import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  adjustStock,
  deleteCategory,
  deleteProduct,
  deleteServiceZone,
  getBanners,
  getBatches,
  getBrands,
  getCategories,
  getCoupons,
  getDeliverySlots,
  getMovements,
  getPriceDropAlerts,
  getProductById,
  getProducts,
  getPromoAnnouncement,
  getReviews,
  getRiders,
  getServiceZones,
  getStoreSettings,
  moderateReview,
  receiveStock,
  saveProduct,
  updatePromoAnnouncement,
  updateStoreSettings,
  upsertBanner,
  upsertBrand,
  upsertCategory,
  upsertCoupon,
  upsertDeliverySlot,
  upsertRider,
  upsertServiceZone,
} from '../repositories/catalogRepo.ts';
import {
  applyAdminOrderPicking,
  applyAdminOrderStatus,
  getAllOrders,
  getOrderById,
} from '../repositories/orderRepo.ts';
import {
  deleteStaffMember,
  getAuditLogs,
  getStaffMembers,
  listContactRequests,
  listCustomersSummary,
  saveRolePermissionsMap,
  updateContactRequestStatus,
  upsertStaffMember,
} from '../repositories/userRepo.ts';
import {
  AuthedRequest,
  getClientIp,
  hashPassword,
  loadRolePermissionsMap,
  requirePermission,
  requireStaff,
  writeAuditLog,
} from '../security.ts';
import { calculateAnalyticsSummary } from '../../lib/commerce.ts';
import {
  MAX_PRODUCT_IMAGE_DATA_URL_LENGTH,
  MAX_PRODUCT_IMAGES,
  normalizeProductImages,
} from '../../lib/productMedia.ts';
import {
  normalizePromoAnnouncementUpdate,
  sanitizePromoImageUrl,
  sanitizePromoTarget,
} from '../../lib/promoModal.ts';
import { resolveGatewayAvailability } from '../../lib/payments.ts';
import {
  hasPermission,
  RBAC_MODULES,
  updateRolePermissionsSafe,
} from '../../lib/rbac.ts';
import {
  Banner,
  Brand,
  Category,
  Coupon,
  DeliverySlot,
  OrderStatus,
  Product,
  RbacModuleId,
  Rider,
  RolePermissionSet,
  ServiceZone,
  SM_MART_INFO,
  StaffMember,
  StaffRole,
} from '../../lib/types.ts';

export function createAdminRouter(): Router {
  const router = Router();

  router.get('/overview', requireStaff(), async (req: AuthedRequest, res, next) => {
    try {
      const [
        products,
        categories,
        brands,
        batches,
        movements,
        orders,
        zones,
        slots,
        coupons,
        riders,
        reviews,
        banners,
        promoAnnouncement,
        priceDropAlerts,
        staff,
        rolePermissions,
        settings,
      ] = await Promise.all([
        getProducts(true),
        getCategories(),
        getBrands(),
        getBatches(),
        getMovements(100),
        getAllOrders(),
        getServiceZones(),
        getDeliverySlots(),
        getCoupons(),
        getRiders(),
        getReviews(false),
        getBanners(),
        getPromoAnnouncement(),
        getPriceDropAlerts(),
        getStaffMembers(),
        loadRolePermissionsMap(),
        getStoreSettings(),
      ]);

      const todayIso = new Date().toISOString().slice(0, 10);
      const analytics = calculateAnalyticsSummary(orders, products, batches, todayIso);

      res.json({
        analytics,
        products,
        categories,
        brands,
        batches,
        movements,
        orders,
        zones,
        slots,
        coupons,
        riders,
        reviews,
        banners,
        promoAnnouncement,
        priceDropAlerts,
        staff,
        rolePermissions: req.session?.role === 'super_admin' ? rolePermissions : undefined,
        settings,
        gatewayAvailability: resolveGatewayAvailability(process.env),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/products', requireStaff(), async (req: AuthedRequest, res, next) => {
    try {
      const existing =
        typeof req.body?.id === 'string' && req.body.id.trim()
          ? await getProductById(req.body.id.trim(), true)
          : null;
      const isUpdatingExisting = Boolean(existing);
      const role = req.session!.role as StaffRole;
      const perms = await loadRolePermissionsMap();
      const canSaveProduct = isUpdatingExisting
        ? hasPermission(role, perms, 'products', 'edit') ||
          hasPermission(role, perms, 'banners', 'edit')
        : hasPermission(role, perms, 'products', 'create');

      if (!canSaveProduct) {
        return res.status(403).json({ error: 'Insufficient permissions to create or edit products.' });
      }

      const schema = z.object({
        id: z.string().trim().max(128).optional(),
        name: z.string().trim().min(1, 'Product name is required.').max(180),
        slug: z.string().trim().max(180).optional(),
        sku: z.string().trim().min(1, 'SKU is required.').max(64),
        barcode: z.string().trim().max(64).optional(),
        images: z
          .array(z.string().trim().max(MAX_PRODUCT_IMAGE_DATA_URL_LENGTH))
          .max(MAX_PRODUCT_IMAGES)
          .optional(),
        videos: z.array(z.string().trim().url().max(1000)).max(3).optional(),
        description: z.string().max(1500).optional(),
        categoryId: z.string().trim().min(1).max(128),
        subcategoryId: z.string().trim().max(128).optional(),
        brandId: z.string().trim().max(128).optional(),
        purchaseCostPaisa: z.coerce.number().int().min(0).max(100_000_000).optional().default(0),
        sellingPricePaisa: z.coerce
          .number()
          .int()
          .min(1, 'Selling price must be positive.')
          .max(100_000_000),
        discountPricePaisa: z.coerce.number().int().min(1).max(100_000_000).optional(),
        unit: z
          .enum(['KG', 'Gram', 'PCS', 'Dozen', 'Litre', 'ML', 'Packet', 'Box', 'Bottle', 'Carton'])
          .optional()
          .default('PCS'),
        productType: z
          .enum(['simple', 'variable', 'weight_based', 'packaged', 'perishable'])
          .optional()
          .default('simple'),
        variants: z.array(z.any()).max(20).optional(),
        allowCustomWeight: z.boolean().optional().default(false),
        minWeightGrams: z.coerce.number().int().positive().max(100_000).optional(),
        maxWeightGrams: z.coerce.number().int().positive().max(500_000).optional(),
        weightStepGrams: z.coerce.number().int().positive().max(50_000).optional(),
        availableStock: z.coerce.number().min(0).max(1_000_000).optional().default(0),
        lowStockThreshold: z.coerce.number().min(0).max(100_000).optional().default(10),
        batchNumber: z.string().trim().max(64).optional(),
        expiryDate: z.string().trim().max(32).optional(),
        tags: z.array(z.string().trim().max(40)).max(20).optional(),
        seoTitle: z.string().trim().max(180).optional(),
        seoDescription: z.string().trim().max(400).optional(),
        isActive: z.boolean().optional().default(true),
        isFeatured: z.boolean().optional().default(false),
        isBestSeller: z.boolean().optional().default(false),
        isDailyDeal: z.boolean().optional().default(false),
        isNewArrival: z.boolean().optional().default(false),
        isSpecialOffer: z.boolean().optional().default(false),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error:
            parsed.error.issues[0]?.message || 'Name, SKU, category, and selling price are required.',
        });
      }

      const body = parsed.data;
      const categories = await getCategories();
      if (!categories.some((c) => c.id === body.categoryId)) {
        return res.status(400).json({ error: 'Selected category does not exist.' });
      }

      const safeImages = normalizeProductImages(body.images || []);
      const nowIso = new Date().toISOString();
      const id = body.id || `prod_${crypto.randomUUID().slice(0, 8)}`;

      const product: Product = {
        id,
        name: body.name,
        slug: body.slug || body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        sku: body.sku,
        barcode: body.barcode || `89640${Date.now().toString().slice(-8)}`,
        images: safeImages,
        videos: body.videos || [],
        description: body.description || '',
        categoryId: body.categoryId,
        subcategoryId: body.subcategoryId,
        brandId: body.brandId,
        purchaseCostPaisa: body.purchaseCostPaisa,
        sellingPricePaisa: body.sellingPricePaisa,
        discountPricePaisa: body.discountPricePaisa,
        unit: body.unit,
        productType: body.productType,
        variants: body.variants || [],
        allowCustomWeight: body.allowCustomWeight,
        minWeightGrams: body.minWeightGrams,
        maxWeightGrams: body.maxWeightGrams,
        weightStepGrams: body.weightStepGrams,
        availableStock: body.availableStock,
        lowStockThreshold: body.lowStockThreshold,
        batchNumber: body.batchNumber,
        expiryDate: body.expiryDate,
        tags: body.tags || [],
        seoTitle: body.seoTitle || `${body.name} | SM MART Haroonabad`,
        seoDescription: body.seoDescription || body.description || '',
        isActive: body.isActive,
        isFeatured: body.isFeatured,
        isBestSeller: body.isBestSeller,
        isDailyDeal: body.isDailyDeal,
        isNewArrival: body.isNewArrival,
        isSpecialOffer: body.isSpecialOffer,
        updatedAt: nowIso,
      };

      const saved = await saveProduct(product);
      await writeAuditLog({
        actorId: req.session!.userId,
        actorEmail: req.session!.email,
        actorRole: req.session!.role,
        action: isUpdatingExisting ? 'product_update' : 'product_create',
        entityType: 'product',
        entityId: product.id,
        details: { sku: product.sku, name: product.name },
        ipAddress: getClientIp(req),
      });

      res.json(saved);
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/products/:id',
    requirePermission('products', 'delete'),
    async (req: AuthedRequest, res, next) => {
      try {
        await deleteProduct(req.params.id);
        await writeAuditLog({
          actorId: req.session!.userId,
          actorEmail: req.session!.email,
          actorRole: req.session!.role,
          action: 'product_delete',
          entityType: 'product',
          entityId: req.params.id,
          ipAddress: getClientIp(req),
        });
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/categories', requireStaff(), async (req: AuthedRequest, res, next) => {
    try {
      const existingCats = await getCategories();
      const isUpdating = Boolean(
        typeof req.body?.id === 'string' && existingCats.some((c) => c.id === req.body.id)
      );
      const role = req.session!.role as StaffRole;
      const perms = await loadRolePermissionsMap();
      if (!hasPermission(role, perms, 'categories', isUpdating ? 'edit' : 'create')) {
        return res.status(403).json({ error: 'Insufficient permissions to manage categories.' });
      }

      const schema = z.object({
        id: z.string().trim().max(128).optional(),
        name: z.string().trim().min(1, 'Category name is required.').max(120),
        slug: z.string().trim().max(120).optional(),
        description: z.string().max(400).optional(),
        imageUrl: z.string().max(500).optional(),
        iconKey: z.string().max(40).optional(),
        displayOrder: z.coerce.number().int().min(1).max(1000).optional(),
        isActive: z.boolean().optional().default(true),
        subcategories: z.array(z.any()).max(40).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message || 'Category name is required.' });
      }
      const body = parsed.data;
      const nowIso = new Date().toISOString();
      const id = body.id || `cat_${crypto.randomUUID().slice(0, 8)}`;

      const cat: Category = {
        id,
        name: body.name,
        slug: body.slug || body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        description: body.description || '',
        imageUrl: sanitizePromoImageUrl(body.imageUrl),
        iconKey: body.iconKey || 'package',
        displayOrder: body.displayOrder ?? existingCats.length + 1,
        isActive: body.isActive,
        subcategories: body.subcategories || [],
        updatedAt: nowIso,
      };
      await upsertCategory(cat);
      const categories = await getCategories();
      res.json({ category: cat, categories });
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/categories/:id',
    requirePermission('categories', 'delete'),
    async (req, res, next) => {
      try {
        await deleteCategory(req.params.id);
        const categories = await getCategories();
        res.json({ categories });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/brands',
    requirePermission('categories', 'create'),
    async (req, res, next) => {
      try {
        const schema = z.object({
          id: z.string().trim().max(128).optional(),
          name: z.string().trim().min(1, 'Brand name is required.').max(120),
          isActive: z.boolean().optional().default(true),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: 'Brand name is required.' });
        const { name, isActive } = parsed.data;
        const id = parsed.data.id || `brand_${crypto.randomUUID().slice(0, 6)}`;
        const brand: Brand = {
          id,
          name,
          slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          isActive,
        };
        await upsertBrand(brand);
        const brands = await getBrands();
        res.json({ brands });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/stock/receive',
    requirePermission('products', 'create'),
    async (req: AuthedRequest, res, next) => {
      try {
        const schema = z.object({
          productId: z.string().trim().min(1).max(128),
          batchNumber: z.string().trim().max(64).optional(),
          expiryDate: z.string().trim().max(32).optional(),
          quantity: z.coerce.number().positive('Quantity must be positive.').max(1_000_000),
          unitCostPaisa: z.coerce.number().int().min(0).max(100_000_000).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: parsed.error.issues[0]?.message || 'Valid stock receipt required.',
          });
        }
        const result = await receiveStock({
          ...parsed.data,
          actorName: req.session!.name,
        });
        if (!result) return res.status(404).json({ error: 'Product not found.' });

        await writeAuditLog({
          actorId: req.session!.userId,
          actorEmail: req.session!.email,
          actorRole: req.session!.role,
          action: 'stock_receive',
          entityType: 'product',
          entityId: parsed.data.productId,
          details: { quantity: parsed.data.quantity, batchNumber: result.batch.batchNumber },
          ipAddress: getClientIp(req),
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/stock/adjust',
    requirePermission('products', 'edit'),
    async (req: AuthedRequest, res, next) => {
      try {
        const schema = z.object({
          productId: z.string().trim().min(1).max(128),
          type: z.enum(['adjust', 'damaged']),
          quantity: z.coerce
            .number()
            .refine((v) => Number.isFinite(v) && v !== 0, 'Adjustment quantity required.'),
          note: z.string().trim().max(300).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: parsed.error.issues[0]?.message || 'Adjustment quantity required.',
          });
        }
        const result = await adjustStock({
          ...parsed.data,
          actorName: req.session!.name,
        });
        if (!result) return res.status(404).json({ error: 'Product not found.' });

        await writeAuditLog({
          actorId: req.session!.userId,
          actorEmail: req.session!.email,
          actorRole: req.session!.role,
          action: `stock_${parsed.data.type}`,
          entityType: 'product',
          entityId: parsed.data.productId,
          details: { quantity: parsed.data.quantity, note: parsed.data.note },
          ipAddress: getClientIp(req),
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/orders/:id/picking',
    requirePermission('orders', 'update_order_status'),
    async (req: AuthedRequest, res, next) => {
      try {
        const order = await getOrderById(req.params.id);
        if (!order) return res.status(404).json({ error: 'Order not found.' });

        const schema = z.object({
          updates: z
            .array(
              z.object({
                itemId: z.string().min(1).max(128),
                picked: z.boolean().optional().default(true),
                actualWeightGrams: z.coerce.number().positive().max(500_000).optional(),
                unavailable: z.boolean().optional(),
                substituteProductName: z.string().trim().max(180).optional(),
                substituteUnitPricePaisa: z.coerce.number().int().min(0).max(100_000_000).optional(),
              })
            )
            .max(100)
            .optional()
            .default([]),
          nextStatus: z
            .enum([
              'new_order',
              'confirmed',
              'picking',
              'weighing',
              'substitution_review',
              'packed',
              'ready_for_delivery',
              'out_for_delivery',
              'delivered',
              'cancelled',
              'refunded',
            ])
            .optional()
            .default('weighing'),
          note: z.string().trim().max(300).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Invalid picking update payload.' });
        }

        const result = await applyAdminOrderPicking({
          order,
          updates: parsed.data.updates,
          nextStatus: parsed.data.nextStatus as OrderStatus,
          note: parsed.data.note,
          actorName: req.session!.name,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/orders/:id/status',
    requirePermission('orders', 'update_order_status'),
    async (req: AuthedRequest, res, next) => {
      try {
        const order = await getOrderById(req.params.id);
        if (!order) return res.status(404).json({ error: 'Order not found.' });

        const schema = z.object({
          status: z
            .enum([
              'new_order',
              'confirmed',
              'picking',
              'weighing',
              'substitution_review',
              'packed',
              'ready_for_delivery',
              'out_for_delivery',
              'delivered',
              'cancelled',
              'refunded',
            ])
            .optional(),
          paymentStatus: z
            .enum([
              'pending',
              'awaiting_whatsapp_confirmation',
              'paid',
              'cod_collected',
              'failed',
              'refunded',
            ])
            .optional(),
          riderId: z.string().trim().max(128).optional(),
          codCollectedPaisa: z.coerce.number().int().min(0).max(100_000_000).optional(),
          deliveryNote: z.string().trim().max(300).optional(),
          failedDeliveryReason: z.string().trim().max(300).optional(),
          note: z.string().trim().max(300).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Invalid order status update payload.' });
        }

        let riderName: string | undefined;
        if (parsed.data.riderId && parsed.data.riderId !== '') {
          const riders = await getRiders();
          const rider = riders.find((r) => r.id === parsed.data.riderId);
          if (!rider) {
            return res.status(400).json({ error: 'Selected rider was not found.' });
          }
          riderName = rider.name;
        }

        const updated = await applyAdminOrderStatus({
          order,
          status: parsed.data.status,
          paymentStatus: parsed.data.paymentStatus,
          riderId: parsed.data.riderId,
          riderName,
          codCollectedPaisa: parsed.data.codCollectedPaisa,
          deliveryNote: parsed.data.deliveryNote,
          failedDeliveryReason: parsed.data.failedDeliveryReason,
          note: parsed.data.note,
          actorName: req.session!.name,
        });

        await writeAuditLog({
          actorId: req.session!.userId,
          actorEmail: req.session!.email,
          actorRole: req.session!.role,
          action: 'order_status_update',
          entityType: 'order',
          entityId: order.id,
          details: { orderNumber: order.orderNumber, status: updated.status },
          ipAddress: getClientIp(req),
        });

        res.json({ order: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/zones',
    requirePermission('riders', 'edit'),
    async (req, res, next) => {
      try {
        const schema = z.object({
          id: z.string().trim().max(128).optional(),
          city: z.string().trim().max(80).optional().default('Haroonabad'),
          areaName: z.string().trim().min(1, 'Area name is required.').max(120),
          deliveryAvailable: z.boolean().optional().default(true),
          rulesConfirmed: z.boolean().optional().default(true),
          chargePaisa: z.coerce.number().int().min(0).max(1_000_000).nullable().optional(),
          minOrderPaisa: z.coerce.number().int().min(0).max(10_000_000).nullable().optional(),
          freeDeliveryThresholdPaisa: z.coerce
            .number()
            .int()
            .min(0)
            .max(50_000_000)
            .nullable()
            .optional(),
          cutoffTime: z.string().trim().max(40).optional().default(''),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res
            .status(400)
            .json({ error: parsed.error.issues[0]?.message || 'Area name is required.' });
        }
        const body = parsed.data;
        const nowIso = new Date().toISOString();
        const zone: ServiceZone = {
          id: body.id || `zone_${crypto.randomUUID().slice(0, 8)}`,
          city: body.city,
          areaName: body.areaName,
          deliveryAvailable: body.deliveryAvailable,
          rulesConfirmed: body.rulesConfirmed,
          chargePaisa: body.chargePaisa ?? null,
          minOrderPaisa: body.minOrderPaisa ?? null,
          freeDeliveryThresholdPaisa: body.freeDeliveryThresholdPaisa ?? null,
          cutoffTime: body.cutoffTime,
          updatedAt: nowIso,
        };
        await upsertServiceZone(zone);
        const [zones, settings] = await Promise.all([getServiceZones(), getStoreSettings()]);
        res.json({ zones, settings });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/zones/:id',
    requirePermission('riders', 'delete'),
    async (req, res, next) => {
      try {
        await deleteServiceZone(req.params.id);
        const zones = await getServiceZones();
        res.json({ zones });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/slots',
    requirePermission('riders', 'edit'),
    async (req, res, next) => {
      try {
        const schema = z.object({
          id: z.string().trim().max(128).optional(),
          label: z.string().trim().min(1, 'Slot label required.').max(80),
          cutoffTime: z.string().trim().max(20).optional().default(''),
          capacity: z.coerce.number().int().min(0).max(5000).optional().default(25),
          isActive: z.boolean().optional().default(true),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: 'Slot label required.' });
        const body = parsed.data;
        const slot: DeliverySlot = {
          id: body.id || `slot_${crypto.randomUUID().slice(0, 6)}`,
          label: body.label,
          cutoffTime: body.cutoffTime,
          capacity: body.capacity,
          isActive: body.isActive,
        };
        await upsertDeliverySlot(slot);
        const slots = await getDeliverySlots();
        res.json({ slots });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/settings',
    requirePermission('settings', 'edit'),
    async (req: AuthedRequest, res, next) => {
      try {
        const schema = z.object({
          hoursConfigured: z.boolean().optional(),
          deliveryConfigured: z.boolean().optional(),
          temporarilyClosed: z.boolean().optional(),
          closureReason: z.string().trim().max(300).optional(),
          weeklySchedule: z
            .array(
              z.object({
                day: z.enum([
                  'monday',
                  'tuesday',
                  'wednesday',
                  'thursday',
                  'friday',
                  'saturday',
                  'sunday',
                ]),
                label: z.string().trim().min(1).max(20),
                isOpen: z.boolean(),
                openTime: z.string().trim().max(16),
                closeTime: z.string().trim().max(16),
              })
            )
            .length(7)
            .optional(),
          holidays: z
            .array(
              z.object({
                id: z.string().trim().min(1).max(64),
                date: z.string().trim().min(1).max(32),
                title: z.string().trim().min(1).max(120),
              })
            )
            .max(50)
            .optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Invalid store settings payload.' });
        }
        const current = await getStoreSettings();
        const nowIso = new Date().toISOString();
        const nextSettings = await updateStoreSettings({
          ...current,
          ...(parsed.data.hoursConfigured !== undefined
            ? { hoursConfigured: parsed.data.hoursConfigured }
            : {}),
          ...(parsed.data.deliveryConfigured !== undefined
            ? { deliveryConfigured: parsed.data.deliveryConfigured }
            : {}),
          ...(parsed.data.temporarilyClosed !== undefined
            ? { temporarilyClosed: parsed.data.temporarilyClosed }
            : {}),
          ...(parsed.data.closureReason !== undefined
            ? { closureReason: parsed.data.closureReason }
            : {}),
          ...(parsed.data.weeklySchedule !== undefined
            ? { weeklySchedule: parsed.data.weeklySchedule }
            : {}),
          ...(parsed.data.holidays !== undefined ? { holidays: parsed.data.holidays } : {}),
          id: 'public',
          storeName: SM_MART_INFO.name,
          updatedAt: nowIso,
        });
        await writeAuditLog({
          actorId: req.session!.userId,
          actorEmail: req.session!.email,
          actorRole: req.session!.role,
          action: 'settings_update',
          entityType: 'store_settings',
          entityId: 'public',
          ipAddress: getClientIp(req),
        });
        res.json({ settings: nextSettings });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/coupons',
    requirePermission('banners', 'create'),
    async (req, res, next) => {
      try {
        const schema = z
          .object({
            id: z.string().trim().max(128).optional(),
            code: z.string().trim().min(2, 'Coupon code required.').max(40),
            discountType: z.enum(['percentage', 'fixed']).optional().default('percentage'),
            value: z.coerce.number().int().min(0).max(10_000_000).default(0),
            minOrderPaisa: z.coerce.number().int().min(0).max(50_000_000).optional().default(0),
            expiresAt: z.string().trim().max(32).optional(),
            isActive: z.boolean().optional().default(true),
          })
          .refine((v) => v.discountType !== 'percentage' || v.value <= 100, {
            message: 'Percentage discount cannot exceed 100%.',
          });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res
            .status(400)
            .json({ error: parsed.error.issues[0]?.message || 'Coupon code required.' });
        }
        const body = parsed.data;
        const coupon: Coupon = {
          id: body.id || `coup_${crypto.randomUUID().slice(0, 6)}`,
          code: body.code.toUpperCase(),
          discountType: body.discountType,
          value: body.value,
          minOrderPaisa: body.minOrderPaisa,
          expiresAt: body.expiresAt,
          isActive: body.isActive,
        };
        await upsertCoupon(coupon);
        const coupons = await getCoupons();
        res.json({ coupons });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/riders',
    requirePermission('riders', 'edit'),
    async (req, res, next) => {
      try {
        const schema = z.object({
          id: z.string().trim().max(128).optional(),
          name: z.string().trim().min(1, 'Rider name required.').max(120),
          whatsapp: z.string().trim().max(30).optional().default(SM_MART_INFO.whatsappDisplay),
          vehicle: z.string().trim().max(60).optional().default('Motorcycle'),
          isAvailable: z.boolean().optional().default(true),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: 'Rider name required.' });
        const body = parsed.data;
        const rider: Rider = {
          id: body.id || `rider_${crypto.randomUUID().slice(0, 6)}`,
          name: body.name,
          whatsapp: body.whatsapp,
          vehicle: body.vehicle,
          isAvailable: body.isAvailable,
        };
        await upsertRider(rider);
        const riders = await getRiders();
        res.json({ riders });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/banners',
    requirePermission('banners', 'edit'),
    async (req, res, next) => {
      try {
        const schema = z.object({
          id: z.string().trim().max(128).optional(),
          title: z.string().trim().min(1, 'Banner title required.').max(160),
          subtitle: z.string().trim().max(320).optional().default(''),
          ctaLabel: z.string().trim().max(60).optional().default('Shop Now'),
          ctaTarget: z.string().trim().max(200).optional().default('/shop'),
          imageUrl: z.string().trim().max(500).optional(),
          isActive: z.boolean().optional().default(true),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: 'Banner title required.' });
        const body = parsed.data;
        const banner: Banner = {
          id: body.id || `banner_${crypto.randomUUID().slice(0, 6)}`,
          title: body.title,
          subtitle: body.subtitle,
          ctaLabel: body.ctaLabel,
          ctaTarget: sanitizePromoTarget(body.ctaTarget),
          imageUrl: sanitizePromoImageUrl(body.imageUrl),
          isActive: body.isActive,
        };
        await upsertBanner(banner);
        const banners = await getBanners();
        res.json({ banners });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/promo-announcement',
    requirePermission('banners', 'edit'),
    async (req, res, next) => {
      try {
        const schema = z.object({
          enabled: z.boolean().optional(),
          badgeText: z.string().trim().min(1).max(60).optional(),
          title: z.string().trim().min(1, 'Announcement title is required.').max(90).optional(),
          description: z.string().trim().max(280).optional(),
          highlights: z.array(z.string().trim().max(90)).max(4).optional(),
          ctaLabel: z.string().trim().min(1).max(40).optional(),
          ctaTarget: z.string().trim().max(200).optional(),
          imageUrl: z.string().trim().max(300).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: parsed.error.issues[0]?.message || 'Invalid announcement payload.',
          });
        }
        const current = await getPromoAnnouncement();
        const nextPromo = normalizePromoAnnouncementUpdate(current, parsed.data);
        await updatePromoAnnouncement(nextPromo);
        res.json({ promoAnnouncement: nextPromo });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/reviews/:id/moderate',
    requirePermission('customers', 'edit'),
    async (req, res, next) => {
      try {
        const parsed = z.object({ isApproved: z.boolean() }).safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'isApproved boolean required.' });
        }
        const ok = await moderateReview(req.params.id, parsed.data.isApproved);
        if (!ok) return res.status(404).json({ error: 'Review not found.' });
        const reviews = await getReviews(false);
        res.json({ reviews });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/staff', requireStaff(), async (req: AuthedRequest, res, next) => {
    try {
      const existingStaff = await getStaffMembers();
      const isUpdating = Boolean(
        typeof req.body?.id === 'string' && existingStaff.some((s) => s.id === req.body.id)
      );
      const role = req.session!.role as StaffRole;
      const perms = await loadRolePermissionsMap();
      if (role !== 'super_admin' && !hasPermission(role, perms, 'staff', isUpdating ? 'edit' : 'create')) {
        return res.status(403).json({ error: 'Insufficient permissions to manage staff accounts.' });
      }
      const schema = z.object({
        id: z.string().trim().max(128).optional(),
        name: z.string().trim().min(1, 'Staff name is required.').max(120),
        email: z.string().trim().email('Valid email address required.').max(180),
        phone: z.string().trim().max(30).optional(),
        role: z.enum(['store_manager', 'inventory_clerk', 'picker_packer', 'rider']),
        isActive: z.boolean().optional().default(true),
        passcode: z
          .string()
          .trim()
          .min(6, 'Custom passcode must be at least 6 characters.')
          .max(128)
          .optional()
          .or(z.literal('')),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error:
            parsed.error.issues[0]?.message || 'Valid staff name, email, and role are required.',
        });
      }
      const body = parsed.data;
      const id = body.id || `staff_${crypto.randomUUID().slice(0, 6)}`;
      const existingMember = existingStaff.find((member) => member.id === id);
      // Platform ownership is never delegated through the client staff editor.
      if (body.role === 'super_admin' || existingMember?.role === 'super_admin') {
        return res.status(403).json({
          error: 'Platform Super Admin accounts are protected and can only be managed through the private platform-owner process.',
        });
      }
      const passcodeObj =
        body.passcode && body.passcode.length >= 6 ? hashPassword(body.passcode) : undefined;
      const member: StaffMember = {
        id,
        name: body.name,
        email: body.email.toLowerCase(),
        phone: body.phone || undefined,
        role: body.role,
        isActive: body.isActive,
        hasCustomPasscode: Boolean(passcodeObj),
      };
      const staff = await upsertStaffMember(member, passcodeObj);
      await writeAuditLog({
        actorId: req.session!.userId,
        actorEmail: req.session!.email,
        actorRole: req.session!.role,
        action: isUpdating ? 'staff_updated' : 'staff_created',
        entityType: 'staff',
        entityId: id,
        details: { role: body.role, isActive: body.isActive },
        ipAddress: getClientIp(req),
      });
      res.json({ staff });
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/staff/:id',
    requireStaff(),
    async (req, res, next) => {
      try {
        const existingStaff = await getStaffMembers();
        const target = existingStaff.find((member) => member.id === req.params.id);
        const role = (req as AuthedRequest).session!.role as StaffRole;
        const perms = await loadRolePermissionsMap();
        if (role !== 'super_admin' && !hasPermission(role, perms, 'staff', 'delete')) {
          return res.status(403).json({ error: 'Insufficient permissions to remove staff accounts.' });
        }
        if (target?.role === 'super_admin' || req.params.id === 'staff_admin') {
          return res.status(403).json({
            error: 'Platform Super Admin accounts cannot be removed from the store staff panel.',
          });
        }
        const staff = await deleteStaffMember(req.params.id);
        await writeAuditLog({
          actorId: (req as AuthedRequest).session!.userId,
          actorEmail: (req as AuthedRequest).session!.email,
          actorRole: (req as AuthedRequest).session!.role,
          action: 'staff_deleted',
          entityType: 'staff',
          entityId: req.params.id,
          ipAddress: getClientIp(req),
        });
        res.json({ staff });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/roles', requirePermission('roles', 'view'), async (_req, res, next) => {
    try {
      const rolePermissions = await loadRolePermissionsMap();
      res.json({ rolePermissions });
    } catch (err) {
      next(err);
    }
  });

  router.post('/roles', requireStaff(['super_admin']), async (req, res, next) => {
    try {
      const actionSchema = z.object({
        view: z.boolean(),
        create: z.boolean(),
        edit: z.boolean(),
        delete: z.boolean(),
        update_order_status: z.boolean(),
      });
      const moduleEntries = Object.fromEntries(
        RBAC_MODULES.map((m) => [m.id, actionSchema])
      ) as Record<RbacModuleId, typeof actionSchema>;
      const schema = z.object({
        role: z.enum(['store_manager', 'inventory_clerk', 'picker_packer', 'rider']),
        permissions: z.object(moduleEntries),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid role permissions payload.' });
      }
      const current = await loadRolePermissionsMap();
      const updated = updateRolePermissionsSafe(
        current,
        parsed.data.role,
        parsed.data.permissions as RolePermissionSet
      );
      if (updated.ok === false) {
        return res.status(400).json({
          error: updated.error,
          rolePermissions: updated.rolePermissions,
        });
      }
      await saveRolePermissionsMap(updated.rolePermissions);
      await writeAuditLog({
        actorId: req.session!.userId,
        actorEmail: req.session!.email,
        actorRole: req.session!.role,
        action: 'role_permissions_updated',
        entityType: 'role_permissions',
        entityId: parsed.data.role,
        ipAddress: getClientIp(req),
      });
      res.json({ rolePermissions: updated.rolePermissions });
    } catch (err) {
      next(err);
    }
  });

  router.get('/customers', requirePermission('customers', 'view'), async (_req, res, next) => {
    try {
      const customers = await listCustomersSummary();
      res.json({ customers });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/contact-requests',
    requirePermission('customers', 'view'),
    async (_req, res, next) => {
      try {
        const requests = await listContactRequests();
        res.json({ requests });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/contact-requests/:id',
    requirePermission('customers', 'edit'),
    async (req, res, next) => {
      try {
        const schema = z.object({
          status: z.enum(['open', 'in_progress', 'resolved']),
          adminNote: z.string().trim().max(500).optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Invalid contact request update.' });
        }
        const ok = await updateContactRequestStatus(
          req.params.id,
          parsed.data.status,
          parsed.data.adminNote
        );
        if (!ok) return res.status(404).json({ error: 'Contact request not found.' });
        const requests = await listContactRequests();
        res.json({ requests });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/audit-logs', requireStaff(['super_admin']), async (_req, res, next) => {
    try {
      const logs = await getAuditLogs(100);
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
