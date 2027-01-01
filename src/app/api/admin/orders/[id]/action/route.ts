import { NextRequest } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { fail, ok, errorResponse } from '@/lib/http';
import { requireRoles } from '@/lib/auth/adminGuard';
import { transitionOrder, decrementStockForOrder, restoreStockForOrder } from '@/lib/orders/transitions';
import { enqueueNotification } from '@/lib/orders/notify';

const Body = z.object({
  action: z.enum([
    'approve', 'reject', 'mark_packed', 'mark_shipped', 'mark_delivered',
    'mark_completed', 'mark_returned', 'confirm_payment',
  ]),
  statusNote: z.string().trim().max(500).optional(),
  restock: z.boolean().optional().default(false), // RTO inspection flag — default false
  courierName: z.string().trim().max(100).optional(),
  trackingRef: z.string().trim().max(100).optional(),
  riderPhone: z.string().trim().max(20).optional(),
  receivedAmountNpr: z.number().int().positive().optional(),
});

/**
 * Unified admin order action endpoint with role + state machine enforcement.
 *
 * staff may: mark_packed, mark_shipped, mark_delivered (packing queue only)
 * admin may: everything
 *
 * - approve: atomic stock decrement (fails whole tx if insufficient)
 * - reject: if payment_status = 'paid' → auto 'refund_needed' + outbox alert
 * - mark_returned: restock flag decides stock restore; restore happens ONCE
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await requireRoles(req, ['admin', 'staff']);
    if ('error' in guard) return guard.error;
    const user = guard.user;
    const { id } = await params;

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return fail(400, 'Invalid action.');
    const b = parsed.data;

    const staffAllowed = ['mark_packed', 'mark_shipped', 'mark_delivered'];
    if (user.role === 'staff' && !staffAllowed.includes(b.action)) {
      return fail(403, 'Staff can only update packing and delivery status.');
    }

    // Load order with row lock
    const result = await sql.begin(async (tx) => {
      const [order] = await tx`
        SELECT id, order_status, payment_status, payment_method, total_amount_npr, order_code,
               stock_decremented, restocked
        FROM orders WHERE id = ${id} FOR UPDATE`;
      if (!order) return { error: 'Order not found.', status: 404 };

      switch (b.action) {
        case 'approve': {
          if (order.order_status !== 'pending_approval') return { error: 'Order is not awaiting approval.', status: 409 };
          await transitionOrder(tx, id, ['pending_approval'], 'approved',
            { userId: user.userId, role: user.role }, { approved_at: new Date() }, b.statusNote);
          await decrementStockForOrder(tx, id);
          return { done: true };
        }
        case 'reject': {
          if (!['pending_approval', 'approved'].includes(order.order_status)) {
            return { error: 'Only orders awaiting approval or just approved can be rejected.', status: 409 };
          }
          await transitionOrder(tx, id, ['pending_approval', 'approved'], 'rejected',
            { userId: user.userId, role: user.role }, {}, b.statusNote ?? 'rejected by store');

          // stock restore if approved had decremented
          if (order.order_status === 'approved' && order.stock_decremented && !order.restocked) {
            await tx`
              UPDATE product_variants v SET stock_qty = v.stock_qty + i.qty
              FROM order_items i WHERE i.variant_id = v.id AND i.order_id = ${id}`;
            await tx`UPDATE orders SET stock_decremented = false, restocked = true WHERE id = ${id}`;
          }

          // Paid order rejected → refund_needed flag (never silently lose money)
          if (order.payment_status === 'paid' || order.payment_status === 'pending_verification') {
            await tx`
              UPDATE orders SET payment_status = ${order.payment_status === 'paid' ? 'refund_needed' : 'expired'}
              WHERE id = ${id}`;
            if (order.payment_status === 'paid') {
              await enqueueNotification(tx, `order_rejected_paid:${id}`, 'order_rejected_paid', {
                orderCode: order.order_code, totalNpr: order.total_amount_npr, link: `/admin/orders/${id}`,
              });
            }
          }
          return { done: true };
        }
        case 'mark_packed': {
          await transitionOrder(tx, id, ['approved'], 'packed',
            { userId: user.userId, role: user.role }, { packed_at: new Date() });
          return { done: true };
        }
        case 'mark_shipped': {
          const extra: Record<string, unknown> = { shipped_at: new Date() };
          if (b.courierName) extra.courier_name = b.courierName;
          if (b.trackingRef) extra.tracking_ref = b.trackingRef;
          if (b.riderPhone) extra.rider_phone = b.riderPhone;
          await transitionOrder(tx, id, ['packed'], 'shipped',
            { userId: user.userId, role: user.role }, extra);
          return { done: true };
        }
        case 'mark_delivered': {
          await transitionOrder(tx, id, ['shipped'], 'delivered',
            { userId: user.userId, role: user.role }, { delivered_at: new Date() });
          return { done: true };
        }
        case 'mark_completed': {
          await transitionOrder(tx, id, ['delivered'], 'completed',
            { userId: user.userId, role: user.role });
          return { done: true };
        }
        case 'mark_returned': {
          if (!['shipped', 'delivered'].includes(order.order_status)) {
            return { error: 'Only shipped or delivered orders can be marked returned.', status: 409 };
          }
          // restock flag: default FALSE (damaged/unverified) — explicit admin decision
          if (b.restock) {
            await restoreStockForOrder(tx, id, { userId: user.userId, role: user.role }, {
              fromStatuses: ['shipped', 'delivered'],
              toStatus: 'returned',
              setRestockFlag: true,
            });
          } else {
            await transitionOrder(tx, id, ['shipped', 'delivered'], 'returned',
              { userId: user.userId, role: user.role }, {}, b.statusNote ?? 'returned (no restock)');
            if (order.payment_status === 'paid') {
              await tx`UPDATE orders SET payment_status = 'refund_needed' WHERE id = ${id}`;
            }
          }
          return { done: true };
        }
        case 'confirm_payment': {
          // Manual eSewa confirmation — exact amount match required
          if (order.payment_method !== 'esewa') return { error: 'Not an eSewa order.', status: 409 };
          if (order.payment_status !== 'pending_verification') {
            return { error: 'Payment is not awaiting verification.', status: 409 };
          }
          if (typeof b.receivedAmountNpr !== 'number') {
            return { error: 'Enter the exact received amount.', status: 400 };
          }
          if (b.receivedAmountNpr !== order.total_amount_npr) {
            await tx`
              INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
              VALUES (${id}, ${user.userId}, ${user.role}, 'pending_verification', 'pending_verification',
                      ${'amount mismatch: entered ' + b.receivedAmountNpr + ', expected ' + order.total_amount_npr})`;
            return { error: `Amount mismatch: order total is NPR ${order.total_amount_npr}.`, status: 409 };
          }
          await tx`
            UPDATE orders SET payment_status = 'paid',
              payment_verified_by = ${user.userId}, payment_verified_at = now()
            WHERE id = ${id}`;
          await tx`
            INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
            VALUES (${id}, ${user.userId}, ${user.role}, 'pending_verification', 'paid', 'manual QR payment verified')`;
          return { done: true };
        }
      }
    });

    if ('error' in result && result.error) {
      return fail((result as any).status || 409, (result as any).error);
    }
    return ok();
  } catch (e) {
    return errorResponse(e);
  }
}
