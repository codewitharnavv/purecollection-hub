import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { requireRoles } from '@/lib/auth/adminGuard';

/**
 * Admin daily order queue.
 * Tabs: pending_approval (with COD risk indicators), approved (packing list,
 * oldest first), in_transit (shipped), completed/delivered, returned, rejected.
 */
export async function GET(req: NextRequest) {
  const guard = await requireRoles(req, ['admin', 'staff']);
  if ('error' in guard) return guard.error;

  const tab = req.nextUrl.searchParams.get('tab') || 'pending_approval';
  const tabMap: Record<string, string[]> = {
    pending_approval: ['pending_approval'],
    approved: ['approved', 'packed'],
    in_transit: ['shipped'],
    done: ['delivered', 'completed'],
    problems: ['returned', 'rejected', 'cancelled_by_customer', 'expired_unpaid'],
  };
  const statuses = tabMap[tab];
  if (!statuses) return NextResponse.json({ ok: false, error: 'Unknown tab' }, { status: 400 });

  const orders = await sql`
    WITH risk AS (
      SELECT receiver_phone_e164,
        count(*) FILTER (WHERE order_status IN ('rejected','returned'))::int AS bad_count
      FROM orders GROUP BY receiver_phone_e164
    ),
    blocked AS (SELECT phone_e164 FROM phone_blocklist)
    SELECT o.id, o.order_code AS "orderCode", o.order_status AS "status",
           o.payment_method AS "paymentMethod", o.payment_status AS "paymentStatus",
           o.total_amount_npr AS "totalNpr", o.created_at AS "createdAt",
           o.approved_at AS "approvedAt",
           o.ship_municipality AS "municipality", o.ship_ward AS "ward",
           o.ship_area_tole AS "areaTole",
           o.receiver_phone_e164 AS "receiverPhone",
           o.status_note AS "statusNote",
           o.courier_name AS "courierName", o.tracking_ref AS "trackingRef",
           COALESCE(risk.bad_count, 0) AS "riskCount",
           EXISTS (SELECT 1 FROM blocked WHERE blocked.phone_e164 = o.receiver_phone_e164) AS "isBlocked",
           (SELECT json_agg(json_build_object('title', oi.product_title, 'label', oi.variant_label, 'qty', oi.qty))
            FROM order_items oi WHERE oi.order_id = o.id) AS items
    FROM orders o LEFT JOIN risk ON risk.receiver_phone_e164 = o.receiver_phone_e164
    WHERE o.order_status IN ${sql(statuses)}
    ORDER BY ${tab === 'approved' ? sql`o.approved_at ASC NULLS LAST` : sql`o.created_at DESC`}
    LIMIT 100`;

  return NextResponse.json({ ok: true, orders });
}
