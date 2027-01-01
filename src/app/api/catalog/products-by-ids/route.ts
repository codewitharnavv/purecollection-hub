import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

/** Public variant details for the client cart display (price/stock only). */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const ids: string[] = Array.isArray(body?.variantIds) ? body.variantIds.slice(0, 40) : [];
  if (!ids.length) return NextResponse.json({ ok: true, variants: {} });

  const rows = await sql`
    SELECT v.id, p.title, v.size, v.color, v.price_npr AS price, v.stock_qty AS "stockQty", v.is_available AS "isAvailable"
    FROM product_variants v JOIN products p ON p.id = v.product_id
    WHERE v.id IN ${sql(ids)} AND p.is_published = true`;

  return NextResponse.json({ ok: true, variants: Object.fromEntries(rows.map((r) => [r.id, r])) });
}
