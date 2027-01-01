import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { fail, ok, errorResponse } from '@/lib/http';
import { getSessionUser, originOk } from '@/lib/auth/session';
import { transitionOrder } from '@/lib/orders/transitions';

/**
 * Customer cancellation — ONLY while pending_approval.
 * After approval the customer is directed to call the store (stock is being
 * prepared; cancellation is admin-mediated).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!originOk(req)) return fail(403, 'Invalid request origin.');
    const user = await getSessionUser();
    if (!user) return fail(401, 'Login required.');
    const { id } = await params;

    // Verify ownership first (read isolation), then guarded transition
    const [owned] = await sql`SELECT 1 FROM orders WHERE id = ${id} AND user_id = ${user.userId}`;
    if (!owned) return fail(404, 'Order not found.');

    await sql.begin(async (tx) => {
      await transitionOrder(tx, id, ['pending_approval'], 'cancelled_by_customer', {
        userId: user.userId,
        role: 'customer',
      }, {}, 'cancelled by customer');
      // If payment was submitted (manual QR), flag refund path
      await tx`
        UPDATE orders SET payment_status = 'refund_needed'
        WHERE id = ${id} AND payment_status = 'pending_verification'`;
    });

    return ok({ cancelled: true });
  } catch (e) {
    return errorResponse(e);
  }
}
