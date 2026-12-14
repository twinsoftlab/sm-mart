import { v2 as cloudinary } from 'cloudinary';

export const CLOUDINARY_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB images
export const CLOUDINARY_MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB videos
export const CLOUDINARY_ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] as const;
export const CLOUDINARY_ALLOWED_VIDEO_FORMATS = ['mp4', 'mov', 'webm'] as const;
export type CloudinaryResourceType = 'image' | 'video';

export type MediaEntityType = 'product' | 'category' | 'banner' | 'promo';

const FOLDER_BY_ENTITY: Record<MediaEntityType, string> = {
  product: 'sm-mart/products',
  category: 'sm-mart/categories',
  banner: 'sm-mart/banners',
  promo: 'sm-mart/promos',
};

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

/**
 * Verify the configured Cloudinary API key/secret against Cloudinary itself.
 * Returns no credentials or signature material to the caller.
 */
export async function verifyCloudinaryCredentials(): Promise<{
  configured: boolean;
  authenticated: boolean;
  status?: string;
  httpCode?: number;
  message?: string;
}> {
  if (!isCloudinaryConfigured()) {
    return { configured: false, authenticated: false, message: 'Cloudinary environment variables are missing.' };
  }
  configureCloudinary();
  try {
    const result = await cloudinary.api.ping();
    const authenticated = result?.status === 'ok';
    return {
      configured: true,
      authenticated,
      status: typeof result?.status === 'string' ? result.status : undefined,
      message: authenticated ? 'Cloudinary credentials verified.' : 'Cloudinary API did not return OK.',
    };
  } catch (error) {
    const err = error as { http_code?: number; message?: string };
    const httpCode = typeof err.http_code === 'number' ? err.http_code : undefined;
    return {
      configured: true,
      authenticated: false,
      httpCode,
      message: httpCode === 401 || httpCode === 403
        ? 'Cloudinary rejected the API key/secret pair. Re-copy all three values from the same Cloudinary product environment.'
        : 'Cloudinary API verification failed. Check network access and Cloudinary service status.',
    };
  }
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
    api_key: process.env.CLOUDINARY_API_KEY?.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET?.trim(),
    // Cloudinary environments can enforce SHA-256 signatures; use it explicitly
    // so signed browser uploads are compatible with SHA-256-only account settings.
    signature_algorithm: 'sha256',
    secure: true,
  });
}

export function generateSignedUploadParams(entityType: MediaEntityType, entityId?: string, resourceType: CloudinaryResourceType = 'image') {
  if (!isCloudinaryConfigured()) {
    throw new Error(
      'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
    );
  }
  configureCloudinary();

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = FOLDER_BY_ENTITY[entityType] || 'sm-mart/misc';
  const safeEntityId = entityId ? entityId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
  const publicIdPrefix = safeEntityId ? `${safeEntityId}_` : '';

  const allowedFormats = resourceType === 'video' ? CLOUDINARY_ALLOWED_VIDEO_FORMATS : CLOUDINARY_ALLOWED_FORMATS;
  const paramsToSign: Record<string, string | number> = {
    timestamp,
    folder,
    allowed_formats: allowedFormats.join(','),
  };

  if (publicIdPrefix) {
    paramsToSign.public_id_prefix = publicIdPrefix;
  }

  const signature = cloudinary.utils.api_sign_request(
    paramsToSign,
    process.env.CLOUDINARY_API_SECRET!.trim()
  );

  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME!.trim(),
    apiKey: process.env.CLOUDINARY_API_KEY!.trim(),
    timestamp,
    signature,
    folder,
    publicIdPrefix: publicIdPrefix || undefined,
    allowedFormats: [...allowedFormats],
    maxFileSizeBytes: resourceType === 'video' ? CLOUDINARY_MAX_VIDEO_BYTES : CLOUDINARY_MAX_FILE_BYTES,
    resourceType,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      process.env.CLOUDINARY_CLOUD_NAME!.trim()
    )}/${resourceType}/upload`,
  };
}

export async function deleteCloudinaryAsset(publicId: string, resourceType: CloudinaryResourceType = 'image'): Promise<{
  deleted: boolean;
  result?: string;
}> {
  if (!publicId || !isCloudinaryConfigured()) {
    return { deleted: false, result: 'not_configured_or_empty' };
  }
  // Only allow deleting assets inside sm-mart/ folder
  if (!publicId.startsWith('sm-mart/')) {
    throw new Error('Invalid Cloudinary public_id scope.');
  }
  configureCloudinary();
  const res = await cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
    invalidate: true,
  });
  return {
    deleted: res?.result === 'ok' || res?.result === 'not found',
    result: res?.result,
  };
}

export function extractCloudinaryPublicId(url: string, resourceType: CloudinaryResourceType = 'image'): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith('cloudinary.com')) return null;
    // Pattern: /<cloud>/image/upload/(v1234/)?(<public_id>).<ext>
    const match = parsed.pathname.match(new RegExp('/' + resourceType + '/upload/(?:v\\d+/)?(.+?)\\.[a-zA-Z0-9]+$'));
    if (!match || !match[1]) return null;
    const candidate = decodeURIComponent(match[1]);
    return candidate.startsWith('sm-mart/') ? candidate : null;
  } catch {
    return null;
  }
}

export function buildCloudinaryThumbnailUrl(secureUrl: string, width = 400, height = 400): string {
  try {
    const parsed = new URL(secureUrl);
    if (!parsed.hostname.endsWith('cloudinary.com')) return secureUrl;
    const marker = '/image/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return secureUrl;
    const before = parsed.pathname.slice(0, idx + marker.length);
    const after = parsed.pathname.slice(idx + marker.length);
    if (after.startsWith('f_auto') || after.startsWith('c_')) return secureUrl;
    parsed.pathname = `${before}c_fill,w_${width},h_${height},f_auto,q_auto/${after}`;
    return parsed.toString();
  } catch {
    return secureUrl;
  }
}
