import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';

/** Single order detail — only the owner may see it. 404 (not 403) for others. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Login required' }, { status: 401 });
  const { id } = await params;

  const [order] = await sql`
    SELECT id, order_code AS "orderCode", order_status AS "status",
           payment_method AS "paymentMethod", payment_status AS "paymentStatus",
           items_subtotal_npr AS "itemsSubtotal", delivery_charge_npr AS "deliveryCharge",
           total_amount_npr AS "totalNpr",
           ship_province AS "province", ship_district AS "district",
           ship_municipality AS "municipality", ship_ward AS "ward",
           ship_area_tole AS "areaTole", ship_landmark AS "landmark",
           receiver_phone_e164 AS "receiverPhone",
           status_note AS "statusNote", courier_name AS "courierName",
           tracking_ref AS "trackingRef", rider_phone AS "riderPhone",
           esewa_ref_code IS NOT NULL AS "refSubmitted",
           created_at AS "createdAt"
    FROM orders WHERE id = ${id} AND user_id = ${user.userId}`;
  if (!order) return NextResponse.json({ ok: false, error: 'Order not found' }, { status: 404 });

  const items = await sql`
    SELECT product_title AS title, variant_label AS label, unit_price_npr AS "unitPrice", qty
    FROM order_items WHERE order_id = ${id}`;

  const timeline = await sql`
    SELECT to_status AS "toStatus", note, created_at AS "at"
    FROM order_audit_logs WHERE order_id = ${id}
    ORDER BY created_at`;

  return NextResponse.json({ ok: true, order, items, timeline });
}
