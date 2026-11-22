import sharp from 'sharp';

export type NormalizedImage = { data: Buffer; contentType: 'image/webp' };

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
