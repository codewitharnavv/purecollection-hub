import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { requireRoles } from '@/lib/auth/adminGuard';
import { privateObjectUrl } from '@/lib/storage';

/** Admin order detail incl. audit trail + pre-signed receipt link (admin only). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireRoles(_req, ['admin', 'staff']);
  if ('error' in guard) return guard.error;
  const { id } = await params;

  const [order] = await sql`
    SELECT o.*, u.phone_e164 AS "customerPhone"
    FROM orders o JOIN users u ON u.id = o.user_id
    WHERE o.id = ${id}`;
  if (!order) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

  const items = await sql`
    SELECT product_title AS title, variant_label AS label, unit_price_npr AS "unitPrice", qty
    FROM order_items WHERE order_id = ${id}`;

  const audit = await sql`
    SELECT a.from_status AS "fromStatus", a.to_status AS "toStatus", a.note,
           a.actor_role AS "actorRole", a.created_at AS "at"
    FROM order_audit_logs a WHERE a.order_id = ${id} ORDER BY a.created_at`;

  let receiptUrl: string | null = null;
  if (order.esewa_receipt_key) {
    receiptUrl = await privateObjectUrl(order.esewa_receipt_key);
  }

  return NextResponse.json({ ok: true, order, items, audit, receiptUrl });
}
