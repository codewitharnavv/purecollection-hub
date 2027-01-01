import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { fail, ok, errorResponse } from '@/lib/http';
import { requireRoles } from '@/lib/auth/adminGuard';
import { processProductImage, putObject, publicAssetUrl } from '@/lib/storage';

/**
 * Admin image upload → hardened pipeline (magic bytes, no SVG, EXIF strip,
 * decompression-bomb guard, WebP conversion) → public product_images storage.
 * Optional color key ties image to a swatch for image-switching.
 */
export async function POST(req: NextRequest) {
  try {
    const guard = await requireRoles(req, ['admin']);
    if ('error' in guard) return guard.error;

    const form = await req.formData();
    const file = form.get('file');
    const productId = form.get('productId');
    const color = (form.get('color') as string) || null;
    if (!(file instanceof File) || typeof productId !== 'string') {
      return fail(400, 'Choose an image and a product.');
    }

    const [product] = await sql`SELECT id FROM products WHERE id = ${productId}`;
    if (!product) return fail(404, 'Product not found.');

    const buf = Buffer.from(await file.arrayBuffer());
    const processed = await processProductImage(buf, 'product');
    await putObject(processed.storageKey, processed.bytes, processed.contentType);

    await sql`
      INSERT INTO product_images (product_id, storage_key, color, width, height, alt)
      VALUES (${productId}, ${processed.storageKey}, ${color}, ${processed.width}, ${processed.height}, ${file.name})`;

    return ok({ storageKey: processed.storageKey, url: publicAssetUrl(processed.storageKey) });
  } catch (e: any) {
    if (e?.message && !e?.code) return fail(400, e.message);
    return errorResponse(e);
  }
}

/** Delete a product image (admin). */
export async function DELETE(req: NextRequest) {
  try {
    const guard = await requireRoles(req, ['admin']);
    if ('error' in guard) return guard.error;
    const imageId = req.nextUrl.searchParams.get('id');
    if (!imageId) return fail(400, 'Missing image id.');
    await sql`DELETE FROM product_images WHERE id = ${imageId}`;
    return ok();
  } catch (e) {
    return errorResponse(e);
  }
}
