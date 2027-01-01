import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

/**
 * Public catalog list. Published products only.
 * Response contains ZERO admin fields, zero role flags.
 * Filters: q, size, color, material, minPrice, maxPrice, inStock, page.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = sp.get('q')?.trim() || null;
  const size = sp.get('size') || null;
  const color = sp.get('color') || null;
  const material = sp.get('material') || null;
  const minPrice = Number(sp.get('minPrice')) || null;
  const maxPrice = Number(sp.get('maxPrice')) || null;
  const inStock = sp.get('inStock') === '1';
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const perPage = 20;

  const rows = await sql`
    SELECT p.id, p.slug, p.title, p.material, p.compare_at_price_npr AS "compareAtPrice",
      MIN(v.price_npr)::int AS "fromPrice",
      MAX(v.price_npr)::int AS "toPrice",
      SUM(CASE WHEN v.stock_qty > 0 AND v.is_available THEN 1 ELSE 0 END)::int AS "availableVariants",
      COALESCE(
        (SELECT json_agg(pi.storage_key ORDER BY pi.sort_order)
         FROM product_images pi WHERE pi.product_id = p.id), '[]') AS images
    FROM products p
    JOIN product_variants v ON v.product_id = p.id
    WHERE p.is_published = true
      AND (v.is_available = true OR true)
      AND (${q}::text IS NULL OR p.title ILIKE '%' || ${q} || '%' OR p.description ILIKE '%' || ${q} || '%')
      AND (${size}::text IS NULL OR v.size = ${size})
      AND (${color}::text IS NULL OR v.color = ${color})
      AND (${material}::text IS NULL OR p.material = ${material})
      AND (${minPrice}::int IS NULL OR v.price_npr >= ${minPrice})
      AND (${maxPrice}::int IS NULL OR v.price_npr <= ${maxPrice})
      AND (${inStock} = false OR v.stock_qty > 0)
    GROUP BY p.id
    HAVING SUM(CASE WHEN v.stock_qty > 0 AND v.is_available THEN 1 ELSE 0 END) > 0
    ORDER BY p.is_featured DESC, p.sort_order, p.created_at DESC
    LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`;

  for (const r of rows as any[]) {
    r.images = (r.images || []).map((k: string) => k);
  }

  return NextResponse.json({ ok: true, products: rows, page, perPage });
}
