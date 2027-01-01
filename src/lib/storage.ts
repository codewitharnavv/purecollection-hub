import 'server-only';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';

/**
 * Storage: public vs private prefixes, hardened upload pipeline.
 * - Magic-byte sniffing (never trust MIME/extension)
 * - SVG rejected outright
 * - sharp limitInputPixels against decompression bombs
 * - EXIF/metadata stripped via sharp rotate+toFormat
 * - Output converted to WebP
 *
 * Storage backend is S3-compatible (Cloudflare R2). If S3 env is absent
 * (local dev), files fall back to ./uploads with the same key structure.
 */

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_PIXELS = 40_000_000; // ~6000x6000

// ---- magic byte sniffing ----
function sniffImage(buf: Buffer): 'jpeg' | 'png' | 'webp' | 'gif' | 'heic' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'gif';
  // ftyp box with heic/heix/mif1 brand
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12);
    if (['heic', 'heix', 'mif1', 'hevc'].includes(brand)) return 'heic';
  }
  return null;
}

export interface ProcessedImage {
  storageKey: string;
  width: number;
  height: number;
  bytes: Buffer;
  contentType: string;
}

/**
 * Validate + process an uploaded image. Throws Error with a human-friendly
 * message on any rejection. Returns WebP bytes ready for storage.
 */
export async function processProductImage(
  input: Buffer,
  purpose: 'product' | 'receipt',
): Promise<ProcessedImage> {
  if (input.length > MAX_BYTES) throw new Error('Image is too large (max 8 MB)');
  const kind = sniffImage(input);
  if (!kind) throw new Error('That file is not a supported image format');
  if (kind === 'gif') throw new Error('Animated GIFs are not accepted — please upload a photo');

  let img: sharp.Sharp;
  try {
    img = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
    const meta = await img.metadata();
    if (!meta.width || !meta.height) throw new Error('Unreadable image');

    const webp = await img
      .rotate() // apply EXIF orientation, then strip everything
      .withMetadata({ exif: {}, icc: undefined } as any) // strip EXIF/metadata
      .resize({ width: purpose === 'product' ? 1600 : 1200, withoutEnlargement: true })
      .webp({ quality: purpose === 'product' ? 82 : 75 })
      .toBuffer({ resolveWithObject: true });

    const outKey =
      purpose === 'product'
        ? `product_images/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.webp`
        : `payment_receipts/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.webp`;

    return {
      storageKey: outKey,
      width: webp.info.width,
      height: webp.info.height,
      bytes: webp.data,
      contentType: 'image/webp',
    };
  } catch (e: any) {
    if (e?.message?.includes('pixel') || e?.message?.includes('large')) {
      throw new Error('Image dimensions are too large');
    }
    throw new Error('Could not process that image — please try a different photo');
  }
}

// ---- S3-compatible backend (R2) ----
let s3: S3Client | null = null;
function s3Client(): S3Client | null {
  if (!process.env.S3_ENDPOINT || !process.env.S3_ACCESS_KEY_ID) return null;
  if (!s3) {
    s3 = new S3Client({
      region: 'auto',
      endpoint: process.env.S3_ENDPOINT,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
      },
    });
  }
  return s3;
}

function bucketFor(key: string): string {
  return key.startsWith('product_images/') || key.startsWith('store_assets/')
    ? process.env.S3_BUCKET_PUBLIC || 'purecollection-public'
    : process.env.S3_BUCKET_PRIVATE || 'purecollection-private';
}

export async function putObject(key: string, bytes: Buffer, contentType: string): Promise<void> {
  const client = s3Client();
  if (!client) {
    // Local dev fallback
    const { mkdir, writeFile } = await import('node:fs/promises');
    const path = await import('node:path');
    const full = path.join(process.cwd(), 'uploads', key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, bytes);
    return;
  }
  await client.send(
    new PutObjectCommand({ Bucket: bucketFor(key), Key: key, Body: bytes, ContentType: contentType }),
  );
}

/** Pre-signed URL for PRIVATE objects (receipts, return evidence). Short-lived. */
export async function privateObjectUrl(key: string, expiresSeconds = 300): Promise<string> {
  const client = s3Client();
  if (!client) return `/api/dev-file?key=${encodeURIComponent(key)}`; // dev fallback
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucketFor(key), Key: key }), {
    expiresIn: expiresSeconds,
  });
}

/** Public URL for catalog images (CDN base or local dev route). */
export function publicAssetUrl(key: string): string {
  if (process.env.ASSET_PUBLIC_BASE) {
    return `${process.env.ASSET_PUBLIC_BASE.replace(/\/$/, '')}/${key}`;
  }
  return `/api/dev-file?key=${encodeURIComponent(key)}`;
}
