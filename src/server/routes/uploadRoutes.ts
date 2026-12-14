import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  buildCloudinaryThumbnailUrl,
  deleteCloudinaryAsset,
  extractCloudinaryPublicId,
  generateSignedUploadParams,
  isCloudinaryConfigured,
  verifyCloudinaryCredentials,
  MediaEntityType,
  CloudinaryResourceType,
} from '../cloudinary.ts';
import { dbQuery } from '../db.ts';
import {
  AuthedRequest,
  getClientIp,
  loadRolePermissionsMap,
  requireStaff,
  writeAuditLog,
} from '../security.ts';
import { hasPermission } from '../../lib/rbac.ts';
import { StaffRole } from '../../lib/types.ts';

export function createUploadRouter(): Router {
  const router = Router();

  router.get('/status', requireStaff(), async (_req, res, next) => {
    try {
      const status = await verifyCloudinaryCredentials();
      res.status(status.authenticated ? 200 : status.configured ? 503 : 503).json(status);
    } catch (err) {
      next(err);
    }
  });

  router.post('/signature', requireStaff(), async (req: AuthedRequest, res, next) => {
    try {
      const role = req.session!.role as StaffRole;
      const perms = await loadRolePermissionsMap();
      const canUpload =
        hasPermission(role, perms, 'products', 'create') ||
        hasPermission(role, perms, 'products', 'edit') ||
        hasPermission(role, perms, 'categories', 'edit') ||
        hasPermission(role, perms, 'banners', 'edit');

      if (!canUpload) {
        return res.status(403).json({ error: 'Insufficient permissions to upload media.' });
      }

      const schema = z.object({
        entityType: z.enum(['product', 'category', 'banner', 'promo']).default('product'),
        entityId: z.string().trim().max(128).optional(),
        resourceType: z.enum(['image', 'video']).default('image'),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid upload signature request.' });
      }

      if (!isCloudinaryConfigured()) {
        return res.status(503).json({
          error:
            'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in environment variables.',
        });
      }

      const signed = generateSignedUploadParams(
        parsed.data.entityType as MediaEntityType,
        parsed.data.entityId,
        parsed.data.resourceType as CloudinaryResourceType
      );
      res.json(signed);
    } catch (err) {
      next(err);
    }
  });

  router.post('/register', requireStaff(), async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        publicId: z.string().trim().min(1).max(255),
        resourceType: z.enum(['image', 'video']).default('image'),
        secureUrl: z.string().trim().url().max(1000),
        folder: z.string().trim().max(120).optional().default('sm-mart/products'),
        entityType: z.enum(['product', 'category', 'banner', 'promo']).default('product'),
        entityId: z.string().trim().max(128).optional(),
        format: z.string().trim().max(20).optional(),
        width: z.coerce.number().int().positive().optional(),
        height: z.coerce.number().int().positive().optional(),
        bytes: z.coerce.number().int().positive().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid media metadata payload.' });
      }
      const d = parsed.data;
      // Dynamic-folder Cloudinary accounts may return a bare public_id.
      // The folder is still fixed by the entity type and the URL must be from this cloud.
      const expectedFolderByEntity: Record<string, string> = {
        product: 'sm-mart/products',
        category: 'sm-mart/categories',
        banner: 'sm-mart/banners',
        promo: 'sm-mart/promos',
      };
      const expectedFolder = expectedFolderByEntity[d.entityType];
      const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
      let validCloudinaryUrl = false;
      try {
        const parsedUrl = new URL(d.secureUrl);
        const expectedPath = `/${cloudName}/${d.resourceType}/upload/`;
        validCloudinaryUrl = parsedUrl.protocol === 'https:' &&
          parsedUrl.hostname === 'res.cloudinary.com' &&
          Boolean(cloudName) && parsedUrl.pathname.includes(expectedPath);
      } catch {
        validCloudinaryUrl = false;
      }
      const isExpectedFolderPublicId = d.publicId.startsWith(`${expectedFolder}/`);
      const isDynamicFolderPublicId = !d.publicId.includes('/') && /^[a-zA-Z0-9_-]+$/.test(d.publicId);
      if (d.folder !== expectedFolder || (!isExpectedFolderPublicId && !isDynamicFolderPublicId) || !validCloudinaryUrl) {
        return res.status(400).json({ error: 'Invalid Cloudinary asset folder scope.' });
      }

      await dbQuery(
        `INSERT INTO media_assets (
          id, public_id, secure_url, folder, entity_type, entity_id, format, width, height, bytes, uploaded_by, resource_type
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (public_id) DO UPDATE SET
          secure_url = EXCLUDED.secure_url,
          entity_type = EXCLUDED.entity_type,
          entity_id = EXCLUDED.entity_id,
          resource_type = EXCLUDED.resource_type`,
        [
          `med_${crypto.randomUUID().slice(0, 10)}`,
          d.publicId,
          d.secureUrl,
          d.folder,
          d.entityType,
          d.entityId ?? null,
          d.format ?? null,
          d.width ?? null,
          d.height ?? null,
          d.bytes ?? null,
          req.session!.userId,
          d.resourceType,
        ]
      );

      res.status(201).json({
        ok: true,
        publicId: d.publicId,
        secureUrl: d.secureUrl,
        thumbnailUrl: d.resourceType === 'image' ? buildCloudinaryThumbnailUrl(d.secureUrl) : d.secureUrl,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/delete', requireStaff(), async (req: AuthedRequest, res, next) => {
    try {
      const role = req.session!.role as StaffRole;
      const perms = await loadRolePermissionsMap();
      const canDelete =
        hasPermission(role, perms, 'products', 'edit') ||
        hasPermission(role, perms, 'products', 'delete') ||
        hasPermission(role, perms, 'banners', 'edit') ||
        hasPermission(role, perms, 'categories', 'edit');

      if (!canDelete) {
        return res.status(403).json({ error: 'Insufficient permissions to delete media.' });
      }

      const schema = z.object({
        publicId: z.string().trim().max(255).optional(),
        url: z.string().trim().max(1000).optional(),
        resourceType: z.enum(['image', 'video']).default('image'),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid media delete request.' });
      }

      const targetPublicId =
        parsed.data.publicId ||
        (parsed.data.url ? extractCloudinaryPublicId(parsed.data.url, parsed.data.resourceType) : null);

      if (!targetPublicId) {
        return res.json({ deleted: false, reason: 'not_a_cloudinary_asset' });
      }

      const result = await deleteCloudinaryAsset(targetPublicId, parsed.data.resourceType);
      await dbQuery('DELETE FROM media_assets WHERE public_id = $1', [targetPublicId]);
      await writeAuditLog({
        actorId: req.session!.userId,
        actorEmail: req.session!.email,
        actorRole: req.session!.role,
        action: 'media_delete',
        entityType: 'media_asset',
        entityId: targetPublicId,
        ipAddress: getClientIp(req),
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
