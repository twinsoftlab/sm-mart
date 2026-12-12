import {
  computeScaledDimensions,
  isSupportedImageFileType,
  MAX_PRODUCT_IMAGE_DATA_URL_LENGTH,
  MAX_PRODUCT_UPLOAD_FILE_BYTES,
  PRODUCT_IMAGE_MAX_DIMENSION,
  sanitizeProductImageUrl,
} from './productMedia';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
    img.src = src;
  });
}

export async function readAndOptimizeProductImage(file: File): Promise<string> {
  if (!isSupportedImageFileType(file.type, file.name)) {
    throw new Error('Please upload a JPG, PNG, WebP, or GIF product photo.');
  }
  if (file.size > MAX_PRODUCT_UPLOAD_FILE_BYTES) {
    throw new Error('Image file must be 10 MB or smaller.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  const { width, height } = computeScaledDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    PRODUCT_IMAGE_MAX_DIMENSION
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = sanitizeProductImageUrl(rawDataUrl);
    if (!fallback) {
      throw new Error('Image is too large for browser optimization.');
    }
    return fallback;
  }

  const preferPng = file.type === 'image/png' && rawDataUrl.length <= MAX_PRODUCT_IMAGE_DATA_URL_LENGTH;
  if (file.type !== 'image/png' && file.type !== 'image/webp') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  const candidateFormats = preferPng
    ? ['image/webp', 'image/png', 'image/jpeg']
    : ['image/webp', 'image/jpeg'];
  const qualities = [0.85, 0.74, 0.62, 0.5];

  for (const mime of candidateFormats) {
    for (const q of qualities) {
      const encoded = canvas.toDataURL(mime, q);
      if (encoded.length <= MAX_PRODUCT_IMAGE_DATA_URL_LENGTH) {
        const sanitized = sanitizeProductImageUrl(encoded);
        if (sanitized) return sanitized;
      }
    }
  }

  const fallback = sanitizeProductImageUrl(rawDataUrl);
  if (fallback) return fallback;

  throw new Error('Image remained too large after compression. Please pick a smaller photo.');
}
