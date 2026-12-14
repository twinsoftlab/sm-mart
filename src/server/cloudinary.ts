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

function configureCloudinary(): void {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
    api_key: process.env.CLOUDINARY_API_KEY?.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET?.trim(),
    signature_algorithm: 'sha256',
  });
}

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
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || '';
  if (!cloudName || !apiKey || !apiSecret) {
    return { configured: false, authenticated: false, message: 'One or more Cloudinary environment variables are missing.' };
  }

  const auth = Buffer.from(`${apiKey}:${apiSecret}`, 'utf8').toString('base64');
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/ping`;
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });
    const raw = await response.text();
    let body: { status?: string; error?: { message?: string } } = {};
    try {
      body = JSON.parse(raw) as typeof body;
    } catch {
      // Do not return an HTML body; it can contain infrastructure details.
    }

    if (response.status === 401) {
      return {
        configured: true,
        authenticated: false,
        httpCode: 401,
        message: 'Cloudinary rejected the API Key/Secret pair. Copy the API Key and API Secret again from the same Cloudinary product environment, and confirm the Cloud Name belongs to it.',
      };
    }
    if (response.status === 403) {
      return {
        configured: true,
        authenticated: false,
        httpCode: 403,
        message: 'Cloudinary recognized the request but denied API access. Check the API key permissions and product environment.',
      };
    }
    if (!response.ok) {
      return {
        configured: true,
        authenticated: false,
        httpCode: response.status,
        message: body.error?.message || `Cloudinary Admin API returned HTTP ${response.status}.`,
      };
    }

    const authenticated = body.status === 'ok';
    return {
      configured: true,
      authenticated,
      status: body.status,
      httpCode: response.status,
      message: authenticated ? 'Cloudinary credentials verified.' : 'Cloudinary ping responded, but did not return status=ok.',
    };
  } catch (error) {
    const err = error as { name?: string; cause?: { code?: string }; code?: string };
    const code = err.cause?.code || err.code || '';
    const name = err.name || 'Error';
    const isTimeout = name === 'TimeoutError' || name === 'AbortError' || code === 'ETIMEDOUT';
    const isDns = code === 'ENOTFOUND' || code === 'EAI_AGAIN';
    return {
      configured: true,
      authenticated: false,
      message: isTimeout
        ? 'Connection to Cloudinary timed out from Vercel.'
        : isDns
          ? 'Vercel could not resolve the Cloudinary API hostname (DNS error).'
          : `Could not reach Cloudinary Admin API (${name}${code ? `, ${code}` : ''}).`,
    };
  }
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
  // Dynamic-folder accounts can return a bare public_id. The upload route
  // validates the registered asset folder before allowing deletion.
  if (!publicId.startsWith('sm-mart/') && !/^[a-zA-Z0-9_-]+$/.test(publicId)) {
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
    const match = parsed.pathname.match(new RegExp('/' + resourceType + '/upload/(?:v\\\\d+/)?(.+?)\\\\.[a-zA-Z0-9]+$'));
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
