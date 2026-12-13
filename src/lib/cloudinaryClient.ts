import {
  isSupportedImageFileType,
  MAX_PRODUCT_UPLOAD_FILE_BYTES,
} from './productMedia';

export type CloudinaryEntityType = 'product' | 'category' | 'banner' | 'promo';

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  thumbnailUrl: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
}

const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024;
const SUPPORTED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];


export async function uploadImageToCloudinary(
  file: File,
  authToken: string | null,
  entityType: CloudinaryEntityType = 'product',
  entityId?: string
): Promise<CloudinaryUploadResult> {
  if (!isSupportedImageFileType(file.type, file.name)) {
    throw new Error('Please upload a JPG, PNG, WebP, GIF, or AVIF image.');
  }
  if (file.size > MAX_PRODUCT_UPLOAD_FILE_BYTES) {
    throw new Error('Image file must be 10 MB or smaller.');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const sigRes = await fetch('/api/upload/signature', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({ entityType, entityId }),
  });
  const sigData = await sigRes.json().catch(() => ({}));
  if (!sigRes.ok) {
    throw new Error(sigData.error || 'Could not obtain signed Cloudinary upload credentials.');
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', String(sigData.apiKey));
  formData.append('timestamp', String(sigData.timestamp));
  formData.append('signature', String(sigData.signature));
  formData.append('folder', String(sigData.folder));
  if (Array.isArray(sigData.allowedFormats) && sigData.allowedFormats.length > 0) {
    formData.append('allowed_formats', sigData.allowedFormats.join(','));
  }
  if (sigData.publicIdPrefix) {
    formData.append('public_id_prefix', String(sigData.publicIdPrefix));
  }

  const uploadRes = await fetch(String(sigData.uploadUrl), {
    method: 'POST',
    body: formData,
  });
  const uploadData = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploadData.secure_url || !uploadData.public_id) {
    throw new Error(
      uploadData?.error?.message || 'Cloudinary upload failed. Please try again.'
    );
  }

  const regRes = await fetch('/api/upload/register', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      publicId: uploadData.public_id,
      secureUrl: uploadData.secure_url,
      folder: sigData.folder,
      entityType,
      entityId,
      format: uploadData.format,
      width: uploadData.width,
      height: uploadData.height,
      bytes: uploadData.bytes,
    }),
  });
  const regData = await regRes.json().catch(() => ({}));
  if (!regRes.ok || !regData.ok) {
    throw new Error(regData.error || 'Cloudinary upload succeeded but media registration failed.');
  }

  return {
    secureUrl: String(uploadData.secure_url),
    publicId: String(uploadData.public_id),
    thumbnailUrl:
      typeof regData.thumbnailUrl === 'string'
        ? regData.thumbnailUrl
        : getOptimizedCloudinaryUrl(String(uploadData.secure_url), { width: 400, height: 400 }),
    width: uploadData.width,
    height: uploadData.height,
    format: uploadData.format,
    bytes: uploadData.bytes,
  };
}

export async function uploadVideoToCloudinary(
  file: File,
  authToken: string | null,
  entityId?: string
): Promise<CloudinaryUploadResult> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!SUPPORTED_VIDEO_TYPES.includes(file.type) && !['mp4', 'mov', 'webm'].includes(extension || '')) {
    throw new Error('Please upload an MP4, MOV, or WebM video.');
  }
  if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
    throw new Error('Video file must be 100 MB or smaller.');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const sigRes = await fetch('/api/upload/signature', {
    method: 'POST', credentials: 'include', headers,
    body: JSON.stringify({ entityType: 'product', entityId, resourceType: 'video' }),
  });
  const sigData = await sigRes.json().catch(() => ({}));
  if (!sigRes.ok) throw new Error(sigData.error || 'Could not obtain video upload credentials.');

  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', String(sigData.apiKey));
  formData.append('timestamp', String(sigData.timestamp));
  formData.append('signature', String(sigData.signature));
  formData.append('folder', String(sigData.folder));
  formData.append('allowed_formats', (sigData.allowedFormats || []).join(','));
  if (sigData.publicIdPrefix) formData.append('public_id_prefix', String(sigData.publicIdPrefix));

  const uploadRes = await fetch(String(sigData.uploadUrl), { method: 'POST', body: formData });
  const uploadData = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploadData.secure_url || !uploadData.public_id) {
    throw new Error(uploadData?.error?.message || 'Cloudinary video upload failed.');
  }
  const regRes = await fetch('/api/upload/register', {
    method: 'POST', credentials: 'include', headers,
    body: JSON.stringify({
      publicId: uploadData.public_id, secureUrl: uploadData.secure_url,
      folder: sigData.folder, entityType: 'product', entityId, resourceType: 'video',
      format: uploadData.format, width: uploadData.width, height: uploadData.height, bytes: uploadData.bytes,
    }),
  });
  const regData = await regRes.json().catch(() => ({}));
  if (!regRes.ok || !regData.ok) {
    throw new Error(regData.error || 'Video uploaded but media registration failed.');
  }
  return {
    secureUrl: String(uploadData.secure_url), publicId: String(uploadData.public_id),
    thumbnailUrl: String(uploadData.secure_url), width: uploadData.width,
    height: uploadData.height, format: uploadData.format, bytes: uploadData.bytes,
  };
}

export async function deleteVideoFromCloudinary(urlOrPublicId: string, authToken: string | null): Promise<void> {
  if (!urlOrPublicId) return;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const isUrl = urlOrPublicId.startsWith('http');
  await fetch('/api/upload/delete', {
    method: 'POST', credentials: 'include', headers,
    body: JSON.stringify({ ...(isUrl ? { url: urlOrPublicId } : { publicId: urlOrPublicId }), resourceType: 'video' }),
  }).catch(() => {});
}

export async function deleteImageFromCloudinary(
  urlOrPublicId: string,
  authToken: string | null
): Promise<void> {
  if (!urlOrPublicId) return;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const isUrl = urlOrPublicId.startsWith('http');
  await fetch('/api/upload/delete', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(isUrl ? { url: urlOrPublicId } : { publicId: urlOrPublicId }),
  }).catch(() => {});
}

export function getOptimizedCloudinaryUrl(
  url: string,
  options?: { width?: number; height?: number; crop?: 'fill' | 'fit' | 'limit' }
): string {
  if (!url || !url.includes('res.cloudinary.com')) return url;
  try {
    const parsed = new URL(url);
    const marker = '/image/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return url;
    const before = parsed.pathname.slice(0, idx + marker.length);
    const after = parsed.pathname.slice(idx + marker.length);
    if (after.startsWith('f_auto') || after.startsWith('c_') || after.startsWith('w_')) {
      return url;
    }
    const transforms = ['f_auto', 'q_auto'];
    if (options?.width) transforms.push(`w_${options.width}`);
    if (options?.height) transforms.push(`h_${options.height}`);
    if (options?.crop) transforms.push(`c_${options.crop}`);
    parsed.pathname = `${before}${transforms.join(',')}/${after}`;
    return parsed.toString();
  } catch {
    return url;
  }
}
