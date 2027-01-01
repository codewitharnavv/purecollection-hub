import 'server-only';
import { sql } from '../db';

/**
 * Outbox enqueue — MUST be called inside the same transaction as the business
 * change (e.g., order creation). Payload is minimal & non-PII by design:
 * order code, NPR total, payment method/status, admin deep link.
 * NEVER include customer name, street address, or raw phone.
 */
export async function enqueueNotification(
  tx: any,
  idempotencyKey: string,
  kind: 'new_order' | 'settings_changed' | 'payment_verified' | 'order_rejected_paid',
  payload: Record<string, unknown>,
) {
  const json = JSON.stringify(payload) as any;
  await tx`
    INSERT INTO notification_jobs (idempotency_key, kind, payload)
    VALUES (${idempotencyKey}, ${kind}, ${json}::jsonb)
    ON CONFLICT (idempotency_key) DO NOTHING`;
}
