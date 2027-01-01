import { NextRequest } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { fail, ok, errorResponse } from '@/lib/http';
import { requireRoles } from '@/lib/auth/adminGuard';

const VariantSchema = z.object({
  id: z.string().uuid().optional(),
  size: z.enum(['Single', 'Double', 'Queen', 'King']),
  color: z.string().trim().min(1).max(50),
  material: z.string().trim().max(50).nullable().optional(),
  priceNpr: z.number().int().positive(),
  stockQty: z.number().int().min(0),
  isAvailable: z.boolean().default(true),
});

const ProductSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().regex(/^[a-z0-9-]+$/).min(3).max(120),
  title: z.string().trim().min(3).max(200),
  description: z.string().max(5000).default(''),
  material: z.string().max(100).default(''),
  category: z.string().max(100).default('bedsheet'),
  compareAtPriceNpr: z.number().int().positive().nullable().optional(),
  isPublished: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  variants: z.array(VariantSchema).min(1),
});

/** Admin product list (all, incl. unpublished). */
export async function GET(req: NextRequest) {
  const guard = await requireRoles(req, ['admin']);
  if ('error' in guard) return guard.error;

  const products = await sql`
    SELECT p.*,
      (SELECT json_agg(json_build_object('id', v.id, 'size', v.size, 'color', v.color,
                                         'material', v.material, 'priceNpr', v.price_npr,
                                         'stockQty', v.stock_qty, 'isAvailable', v.is_available))
       FROM product_variants v WHERE v.product_id = p.id) AS variants,
      (SELECT json_agg(json_build_object('id', pi.id, 'storageKey', pi.storage_key,
                                         'color', pi.color, 'width', pi.width, 'height', pi.height))
       FROM product_images pi WHERE pi.product_id = p.id) AS images
    FROM products p ORDER BY p.sort_order, p.created_at DESC`;
  return Response.json({ ok: true, products });
}

/**
 * Create/update product. Publishing invariant enforced server-side:
 * is_published=true requires ≥1 available variant with price>0 AND stock>0.
 */
export async function POST(req: NextRequest) {
  try {
    const guard = await requireRoles(req, ['admin']);
    if ('error' in guard) return guard.error;
    const admin = guard.user;

    const parsed = ProductSchema.safeParse(await req.json());
    if (!parsed.success) return fail(400, 'Please check the product fields.');
    const p = parsed.data;

    if (p.isPublished) {
      const hasSellable = p.variants.some((v) => v.isAvailable && v.priceNpr > 0 && v.stockQty > 0);
      if (!hasSellable) {
        return fail(409, 'To publish, add at least one variation with price and stock.');
      }
    }

    await sql.begin(async (tx) => {
      let productId: string;
      if (p.id) {
        productId = p.id;
        await tx`
          UPDATE products SET slug=${p.slug}, title=${p.title}, description=${p.description},
            material=${p.material}, category=${p.category},
            compare_at_price_npr=${p.compareAtPriceNpr ?? null},
            is_published=${p.isPublished}, is_featured=${p.isFeatured},
            sort_order=${p.sortOrder}, updated_at=now()
          WHERE id=${productId}`;
      } else {
        const [row] = await tx`
          INSERT INTO products (slug, title, description, material, category,
            compare_at_price_npr, is_published, is_featured, sort_order)
          VALUES (${p.slug}, ${p.title}, ${p.description}, ${p.material}, ${p.category},
            ${p.compareAtPriceNpr ?? null}, ${p.isPublished}, ${p.isFeatured}, ${p.sortOrder})
          RETURNING id`;
        productId = row.id;
      }

      for (const v of p.variants) {
        const material = v.material ?? null;
        const variantId: string | null = v.id ?? null;
        if (variantId) {
          await tx`
            UPDATE product_variants SET size=${v.size}, color=${v.color}, material=${material},
              price_npr=${v.priceNpr}, stock_qty=${v.stockQty}, is_available=${v.isAvailable}
            WHERE id=${variantId} AND product_id=${productId}`;
        } else {
          await tx`
            INSERT INTO product_variants (product_id, size, color, material, price_npr, stock_qty, is_available)
            VALUES (${productId}, ${v.size}, ${v.color}, ${material}, ${v.priceNpr}, ${v.stockQty}, ${v.isAvailable})`;
        }
      }

      // product-level audit (no order involved)
      await tx`
        INSERT INTO store_settings_audit (field_name, old_value, new_value, changed_by_user_id)
        VALUES (${`product:${p.slug}`}, NULL, ${p.isPublished ? 'published' : 'unpublished'}, ${admin.userId})`;
    });

    return ok();
  } catch (e: any) {
    if (e?.code === '23505') return fail(409, 'A product with this slug already exists.');
    return errorResponse(e);
  }
}
