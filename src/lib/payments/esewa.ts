import 'server-only';
import { sql } from '../db';

/**
 * eSewa Option A — Manual QR Transfer (v1 launch mode).
 * Customer pays to the configured number/QR, submits ref code + optional receipt.
 * payment_status stays 'pending_verification' until admin confirms the exact amount.
 *
 * Option B (ePay v2 gateway) is feature-flagged behind ESEWA_MODE=epay_v2 and
 * intentionally not activated for launch; esewa_epay_transactions table exists for it.
 */

export async function getStoreSettings() {
  const [s] = await sql`SELECT * FROM store_settings WHERE id = 1`;
  return s;
}

/** Public-safe settings for the checkout screen (no secrets). */
export async function getPublicEsewaInfo() {
  const s = await getStoreSettings();
  return {
    esewaNumber: s?.esewa_number ?? null,
    esewaQrUrl: s?.esewa_qr_asset_url ?? null,
    mode: s?.esewa_mode ?? 'manual_qr',
  };
}

/**
 * Submit an eSewa ref code for an order (customer action).
 * UNIQUE index on esewa_ref_code blocks reuse — surfaces as 'duplicate_ref'.
 * Only allowed while order is pending_approval and unpaid.
 */
export async function submitEsewaRef(
  orderId: string,
  userId: string,
  refCode: string,
  receiptKey: string | null,
): Promise<{ ok: boolean; reason?: 'duplicate_ref' | 'not_allowed' }> {
  try {
    const rows = await sql`
      UPDATE orders
      SET esewa_ref_code = ${refCode},
          esewa_receipt_key = ${receiptKey},
          esewa_ref_submitted_at = now(),
          payment_status = 'pending_verification',
          updated_at = now()
      WHERE id = ${orderId} AND user_id = ${userId}
        AND order_status = 'pending_approval'
        AND payment_method = 'esewa'
        AND payment_status IN ('unpaid', 'failed')
      RETURNING id`;
    if (!rows.length) return { ok: false, reason: 'not_allowed' };
    return { ok: true };
  } catch (e: any) {
    if (e?.code === '23505') return { ok: false, reason: 'duplicate_ref' }; // unique_violation
    throw e;
  }
}

/**
 * Admin confirmation of a manual QR payment.
 * Requires entered received_amount_npr === order.total_amount_npr (exact).
 * Idempotent-ish: only transitions from pending_verification.
 */
export async function adminConfirmEsewaPayment(
  orderId: string,
  adminUserId: string,
  receivedAmountNpr: number,
): Promise<{ ok: boolean; reason?: 'amount_mismatch' | 'wrong_state' }> {
  return sql.begin(async (tx) => {
    const [order] = await tx`
      SELECT id, total_amount_npr, payment_status, payment_method
      FROM orders WHERE id = ${orderId} FOR UPDATE`;
    if (!order) return { ok: false, reason: 'wrong_state' };
    if (order.payment_method !== 'esewa') return { ok: false, reason: 'wrong_state' };
    if (order.payment_status !== 'pending_verification') return { ok: false, reason: 'wrong_state' };
    if (receivedAmountNpr !== order.total_amount_npr) {
      await tx`
        INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
        VALUES (${orderId}, ${adminUserId}, 'admin', ${order.payment_status}, ${order.payment_status},
                ${'amount mismatch: entered ' + receivedAmountNpr + ' expected ' + order.total_amount_npr})`;
      return { ok: false, reason: 'amount_mismatch' };
    }
    await tx`
      UPDATE orders
      SET payment_status = 'paid', payment_verified_by = ${adminUserId}, payment_verified_at = now()
      WHERE id = ${orderId}`;
    await tx`
      INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
      VALUES (${orderId}, ${adminUserId}, 'admin', 'pending_verification', 'paid', 'manual QR verified')`;
    return { ok: true };
  });
}
