import sharp from 'sharp';

export type NormalizedImage = { data: Buffer; contentType: 'image/webp' };
export type BrandAssetKind = 'logo' | 'favicon';
export type NormalizedBrandAsset = {
  data: Buffer;
  contentType: 'image/webp' | 'image/png';
  width: number;
  height: number;
};

/** Accepts small raster uploads only, strips metadata, resizes them, and stores WebP bytes. */
export async function normalizeImageDataUrl(input: unknown, maxInputBytes = 1_500_000): Promise<NormalizedImage> {
  if (typeof input !== 'string') throw new Error('VALIDATION:Choose a valid image.');
  const match = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(input);
  if (!match) throw new Error('VALIDATION:Use a PNG, JPEG, or WebP image.');
  const source = Buffer.from(match[1], 'base64');
  if (!source.length || source.length > maxInputBytes || source.toString('base64') !== match[1]) {
    throw new Error('VALIDATION:Image is empty, invalid, or too large.');
  }
  try {
    const data = await sharp(source, { limitInputPixels: 16_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();
    if (data.length > 2_000_000) throw new Error();
    return { data, contentType: 'image/webp' };
  } catch {
    throw new Error('VALIDATION:Image is invalid or its dimensions are too large.');
  }
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Extracts the largest embedded PNG frame from a standard ICO container. */
function extractLargestPngFromIco(ico: Buffer): Buffer | null {
  if (ico.length < 22) return null;
  if (ico.readUInt16LE(0) !== 0 || ico.readUInt16LE(2) !== 1) return null;
  const count = ico.readUInt16LE(4);
  if (count < 1 || count > 32 || ico.length < 6 + count * 16) return null;

  let best: { area: number; bytes: Buffer } | null = null;
  for (let i = 0; i < count; i++) {
    const base = 6 + i * 16;
    const width = ico.readUInt8(base) || 256;
    const height = ico.readUInt8(base + 1) || 256;
    const size = ico.readUInt32LE(base + 8);
    const offset = ico.readUInt32LE(base + 12);
    if (size < 8 || offset < 6 + count * 16 || offset + size > ico.length) continue;
    const frame = ico.subarray(offset, offset + size);
    if (frame.subarray(0, 8).equals(PNG_SIGNATURE)) {
      const area = width * height;
      if (!best || area > best.area) {
        best = { area, bytes: Buffer.from(frame) };
      }
    }
  }
  return best?.bytes ?? null;
}

/**
 * Normalizes site branding assets (company logo or browser favicon).
 * Strictly accepts raster images (and PNG-embedded ICO for favicon), strips metadata,
 * enforces safe pixel/byte limits, and outputs sanitized WebP (logo) or PNG (favicon).
 */
export async function normalizeBrandAssetDataUrl(
  input: unknown,
  kind: BrandAssetKind,
  maxInputBytes = kind === 'favicon' ? 1_000_000 : 1_500_000,
): Promise<NormalizedBrandAsset> {
  if (typeof input !== 'string') throw new Error('VALIDATION:Choose a valid image file.');
  const pattern = kind === 'favicon'
    ? /^data:image\/(png|jpeg|webp|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/]+={0,2})$/i
    : /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/i;
  const match = pattern.exec(input);
  if (!match) {
    throw new Error(
      kind === 'favicon'
        ? 'VALIDATION:Use a PNG, JPEG, WebP, or ICO image for the favicon.'
        : 'VALIDATION:Use a PNG, JPEG, or WebP image for the logo.',
    );
  }
  const mimeSubtype = match[1].toLowerCase();
  const source = Buffer.from(match[2], 'base64');
  if (!source.length || source.length > maxInputBytes || source.toString('base64') !== match[2]) {
    throw new Error('VALIDATION:Image is empty, invalid, or exceeds the allowed size limit.');
  }

  let rasterBuffer: Buffer = source;
  if (mimeSubtype === 'x-icon' || mimeSubtype === 'vnd.microsoft.icon') {
    const extracted = extractLargestPngFromIco(source);
    if (!extracted) {
      throw new Error('VALIDATION:ICO file must contain a valid PNG icon frame. Upload PNG, WebP, or JPEG instead.');
    }
    rasterBuffer = extracted;
  }

  return normalizeBrandAssetBuffer(rasterBuffer, kind);
}

export async function normalizeBrandAssetBuffer(
  rasterBuffer: Buffer,
  kind: BrandAssetKind,
): Promise<NormalizedBrandAsset> {
  try {
    if (kind === 'favicon') {
      const { data, info } = await sharp(rasterBuffer, { limitInputPixels: 16_000_000, failOn: 'error' })
        .rotate()
        .resize({
          width: 128,
          height: 128,
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .png({ compressionLevel: 9 })
        .toBuffer({ resolveWithObject: true });
      if (!data.length || data.length > 500_000) throw new Error();
      return { data, contentType: 'image/png', width: info.width, height: info.height };
    }

    const { data, info } = await sharp(rasterBuffer, { limitInputPixels: 16_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88, alphaQuality: 100, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    if (!data.length || data.length > 1_000_000) throw new Error();
    return { data, contentType: 'image/webp', width: info.width, height: info.height };
  } catch {
    throw new Error('VALIDATION:Image is invalid or its dimensions are too large.');
  }
}
