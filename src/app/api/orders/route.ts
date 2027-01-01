import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';

/** Customer's own orders. STRICTLY filtered by session user — read isolation. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Login required' }, { status: 401 });

  const orders = await sql`
    SELECT o.id, o.order_code AS "orderCode", o.order_status AS "status",
           o.payment_method AS "paymentMethod", o.payment_status AS "paymentStatus",
           o.total_amount_npr AS "totalNpr", o.created_at AS "createdAt",
           o.status_note AS "statusNote",
           o.courier_name AS "courierName", o.tracking_ref AS "trackingRef",
           (SELECT json_agg(json_build_object('title', oi.product_title, 'label', oi.variant_label,
                                              'qty', oi.qty, 'unitPrice', oi.unit_price_npr))
            FROM order_items oi WHERE oi.order_id = o.id) AS items
    FROM orders o
    WHERE o.user_id = ${user.userId}
    ORDER BY o.created_at DESC
    LIMIT 50`;

  return NextResponse.json({ ok: true, orders });
}
