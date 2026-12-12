export const MAX_PRODUCT_IMAGES = 5;
export const MAX_PRODUCT_IMAGE_DATA_URL_LENGTH = 260_000;
export const MAX_PRODUCT_IMAGE_URL_LENGTH = 1000;
export const MAX_PRODUCT_UPLOAD_FILE_BYTES = 10 * 1024 * 1024;
export const PRODUCT_IMAGE_MAX_DIMENSION = 720;

export const ALLOWED_PRODUCT_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
] as const;

const SAFE_LOCAL_ASSET_REGEX = /^\/(?!\/)(src|assets)\/[a-zA-Z0-9\-_./]+$/;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function isSupportedImageFileType(mimeType: string, fileName?: string): boolean {
  const normalizedMime = mimeType.trim().toLowerCase();
  if ((ALLOWED_PRODUCT_IMAGE_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
    return true;
  }
  if (!normalizedMime && fileName) {
    return /\.(jpe?g|png|webp|gif|avif)$/i.test(fileName.trim());
  }
  return false;
}

export function sanitizeProductImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return trimmed.length <= MAX_PRODUCT_IMAGE_DATA_URL_LENGTH ? trimmed : undefined;
  }

  if (trimmed.length > MAX_PRODUCT_IMAGE_URL_LENGTH) {
    return undefined;
  }

  if (!trimmed.includes('..') && SAFE_LOCAL_ASSET_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }

  return undefined;
}

export function normalizeProductImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of raw) {
    const safe = sanitizeProductImageUrl(item);
    if (!safe || seen.has(safe)) continue;
    seen.add(safe);
    normalized.push(safe);
    if (normalized.length >= MAX_PRODUCT_IMAGES) break;
  }
  return normalized;
}

export function setPrimaryProductImage(images: string[], index: number): string[] {
  if (index <= 0 || index >= images.length) return [...images];
  const selected = images[index];
  return [selected, ...images.filter((_, idx) => idx !== index)];
}

export function removeProductImageAt(images: string[], index: number): string[] {
  if (index < 0 || index >= images.length) return [...images];
  return images.filter((_, idx) => idx !== index);
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number = PRODUCT_IMAGE_MAX_DIMENSION
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  if (width <= maxDimension && height <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
