import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

/** Public product detail. Variants include price + stock only — never admin fields. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const [product] = await sql`
    SELECT id, slug, title, description, material, category,
           compare_at_price_npr AS "compareAtPrice"
    FROM products WHERE slug = ${slug} AND is_published = true`;
  if (!product) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

  const variants = await sql`
    SELECT id, size, color, material, price_npr AS price, stock_qty AS "stockQty", is_available AS "isAvailable"
    FROM product_variants
    WHERE product_id = ${product.id} AND is_available = true
    ORDER BY price_npr, size, color`;

  const images = await sql`
    SELECT storage_key AS "storageKey", color, width, height, alt
    FROM product_images WHERE product_id = ${product.id}
    ORDER BY sort_order`;

  const colors = [...new Set(variants.map((v) => v.color))];

  return NextResponse.json({
    ok: true,
    product: { ...product, colors },
    variants,
    images,
  });
}
