import 'server-only';
import { sql, ConflictError } from '../db';

export type OrderStatus =
  | 'pending_approval' | 'approved' | 'packed' | 'shipped' | 'delivered'
  | 'completed' | 'returned' | 'rejected' | 'cancelled_by_customer' | 'expired_unpaid';

export type PaymentStatus =
  | 'unpaid' | 'pending_verification' | 'paid' | 'failed' | 'refund_needed' | 'expired';

/**
 * Guarded order state transition.
 * Conditional UPDATE — 0 rows means someone changed state first → ConflictError.
 * Writes an audit row in the same transaction (tx parameter).
 */
export async function transitionOrder(
  tx: any,
  orderId: string,
  fromStatuses: OrderStatus[],
  toStatus: OrderStatus,
  actor: { userId: string | null; role: 'customer' | 'staff' | 'admin' | 'system' },
  extraSets: Record<string, unknown> = {},
  note?: string,
): Promise<void> {
  // Column names in extraSets are code-owned constants (approved_at, packed_at,
  // …) — never user input — so a plain SET list built here is safe.
  const extraKeys = Object.keys(extraSets);
  const fromIdx = 3 + extraKeys.length;
  const setList = [
    `order_status = $2`,
    `updated_at = now()`,
    ...extraKeys.map((k, i) => `${k} = $${i + 3}`),
  ].join(', ');
  const params: unknown[] = [orderId, toStatus, ...extraKeys.map((k) => extraSets[k]), fromStatuses];

  const result = await tx.unsafe(
    `UPDATE orders SET ${setList}
     WHERE id = $1 AND order_status = ANY($${fromIdx}::text[])
     RETURNING id, order_status, payment_status`,
    params as any[],
  );
  if (!result.length) throw new ConflictError();

  const auditNote = note ?? '';
  await tx`
    INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
    VALUES (${orderId}, ${actor.userId}, ${actor.role}, ${result[0].order_status}, ${toStatus}, ${auditNote})`;
}

/**
 * Atomically decrement stock for order items inside the Approve transaction.
 * Throws ConflictError if any variant lacks stock (whole tx rolls back).
 */
export async function decrementStockForOrder(tx: any, orderId: string) {
  const decrements = await tx`
    UPDATE product_variants v
    SET stock_qty = v.stock_qty - i.qty
    FROM order_items i
    WHERE i.variant_id = v.id AND i.order_id = ${orderId} AND v.stock_qty >= i.qty
    RETURNING v.id`;
  const [{ expected }] = await tx<{ expected: number }[]>`
    SELECT count(*)::int AS expected FROM order_items WHERE order_id = ${orderId}`;
  if (decrements.length !== expected) throw new ConflictError('Insufficient stock');

  await tx`UPDATE orders SET stock_decremented = true WHERE id = ${orderId}`;
}

/**
 * Restore stock exactly once. Guarded by orders.restocked boolean so double
 * application is physically impossible.
 */
export async function restoreStockForOrder(
  tx: any,
  orderId: string,
  actor: { userId: string | null; role: 'customer' | 'staff' | 'admin' | 'system' },
  opts: { fromStatuses: OrderStatus[]; toStatus: OrderStatus; setRestockFlag?: boolean; note?: string },
) {
  // Claim the restore atomically: only one transition can flip restocked false→true
  const claimed = await tx`
    UPDATE orders SET restocked = true, updated_at = now()
    WHERE id = ${orderId} AND restocked = false AND stock_decremented = true
      AND order_status IN ${sql(opts.fromStatuses)}
    RETURNING id, order_status`;
  if (!claimed.length) throw new ConflictError();

  await tx`
    UPDATE product_variants v
    SET stock_qty = v.stock_qty + i.qty
    FROM order_items i
    WHERE i.variant_id = v.id AND i.order_id = ${orderId}`;

  await tx`
    UPDATE orders SET order_status = ${opts.toStatus} WHERE id = ${orderId}`;

  await tx`
    INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
    VALUES (${orderId}, ${actor.userId}, ${actor.role}, ${claimed[0].order_status}, ${opts.toStatus},
            ${opts.note ?? (opts.setRestockFlag ? 'stock restored' : 'no restock (inspection)')})`;
}
