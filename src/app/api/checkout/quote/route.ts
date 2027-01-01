import { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, errorResponse } from '@/lib/http';
import { sql } from '@/lib/db';
import { quoteDelivery } from '@/lib/delivery';
import { getSessionUser } from '@/lib/auth/session';
import { orderTotal } from '@/lib/money';

const Body = z.object({
  items: z
    .array(z.object({ variantId: z.string().uuid(), qty: z.number().int().min(1).max(10) }))
    .min(1)
    .max(20),
  municipalityId: z.number().int().positive(),
  ward: z.number().int().positive().max(35),
});

/**
 * Server-side cart re-validation + delivery quote.
 * Client NEVER dictates prices or fees — everything recomputed here.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return fail(401, 'Please log in to continue to checkout.');

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return fail(400, 'Your cart looks invalid. Please refresh and try again.');
    const { items, municipalityId, ward } = parsed.data;

    const variantIds = items.map((i) => i.variantId);
    const rows = await sql<
      { id: string; product_id: string; title: string; size: string; color: string; material: string | null; price_npr: number; stock_qty: number; is_available: boolean; is_published: boolean }[]
    >`
      SELECT v.id, v.product_id, p.title, v.size, v.color, v.material, v.price_npr, v.stock_qty, v.is_available, p.is_published
      FROM product_variants v JOIN products p ON p.id = v.product_id
      WHERE v.id IN ${sql(variantIds)}`;

    const byId = new Map(rows.map((r) => [r.id, r]));
    const lineItems = [];
    let subtotal = 0;
    for (const item of items) {
      const v = byId.get(item.variantId);
      if (!v || !v.is_available || !v.is_published) {
        return fail(409, `Sorry, one of the items in your cart is no longer available.`);
      }
      if (v.stock_qty < item.qty) {
        return fail(409, `Only ${v.stock_qty} left of ${v.title} (${v.size}/${v.color}). Please adjust your cart.`);
      }
      subtotal += v.price_npr * item.qty;
      lineItems.push({
        variantId: v.id,
        productId: v.product_id,
        title: v.title,
        label: `${v.size} / ${v.color}`,
        unitPrice: v.price_npr,
        qty: item.qty,
        lineTotal: v.price_npr * item.qty,
      });
    }

    const settings = (await sql`SELECT free_delivery_threshold_npr FROM store_settings WHERE id = 1`)[0];
    const quote = await quoteDelivery(municipalityId, ward);
    let delivery = quote.fee_npr;
    let freeDelivery = false;
    if (settings?.free_delivery_threshold_npr && subtotal >= settings.free_delivery_threshold_npr) {
      delivery = 0;
      freeDelivery = true;
    }

    return Response.json({
      ok: true,
      items: lineItems,
      itemsSubtotal: subtotal,
      deliveryCharge: delivery,
      total: orderTotal(subtotal, delivery),
      freeDelivery,
      zone: quote.zone,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
