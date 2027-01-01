#!/usr/bin/env node
// Background worker: notification outbox, 24h eSewa expiry, OTP purge.
// Run via cron/systemd timer: node scripts/worker.mjs
// Safe to run concurrently — every job is claimed atomically.
import 'dotenv/config';
import postgres from 'postgres';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL missing');
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 2 });

// ---------- 1. Notification outbox (non-PII alerts via Telegram) ----------
async function processOutbox() {
  const jobs = await sql`
    UPDATE notification_jobs
    SET attempts = attempts + 1,
        next_retry_at = now() + make_interval(mins => LEAST(2 ^ attempts, 120)::int)
    WHERE id IN (
      SELECT id FROM notification_jobs
      WHERE status = 'pending' AND (next_retry_at IS NULL OR next_retry_at < now())
      ORDER BY created_at LIMIT 20
    )
    RETURNING id, kind, payload, attempts`;

  for (const job of jobs) {
    try {
      const text = formatMessage(job);
      let sent = false;
      // Preferred: CallMeBot → WhatsApp to the store owner's number (free, unofficial)
      if (process.env.CALLMEBOT_PHONE && process.env.CALLMEBOT_APIKEY) {
        const url =
          `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(process.env.CALLMEBOT_PHONE)}` +
          `&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(process.env.CALLMEBOT_APIKEY)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`callmebot ${res.status}`);
        sent = true;
      }
      // Fallback: Telegram bot
      if (!sent && process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
        const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text, link_preview_options: { is_disabled: true } }),
        });
        if (!res.ok) throw new Error(`telegram ${res.status}`);
        sent = true;
      }
      if (!sent) {
        console.log(`[outbox:dev] ${job.kind}:`, JSON.stringify(job.payload));
      }
      await sql`UPDATE notification_jobs SET status = 'sent', sent_at = now() WHERE id = ${job.id}`;
    } catch (e) {
      const dead = job.attempts >= 8;
      await sql`UPDATE notification_jobs SET status = ${dead ? 'dead' : 'pending'} WHERE id = ${job.id}`;
      console.error(JSON.stringify({ event: 'notification_failed', id: job.id, attempts: job.attempts, error: String(e) }));
    }
  }
  return jobs.length;
}

// Messages are deliberately minimal & non-PII: order code, total, payment, link.
function formatMessage(job) {
  const p = job.payload || {};
  switch (job.kind) {
    case 'new_order':
      return `🛒 New order ${p.orderCode}\nTotal: NPR ${p.totalNpr}\nPayment: ${p.paymentMethod} (${p.paymentStatus})\n${p.link ? `Open: ${process.env.SITE_ORIGIN || ''}${p.link}` : ''}`;
    case 'order_rejected_paid':
      return `⚠️ PAID order rejected — refund needed: ${p.orderCode} (NPR ${p.totalNpr})\n${p.link || ''}`;
    case 'settings_changed':
      return `⚙️ Store settings changed by admin. Fields: ${(p.changedFields || []).join(', ')}\n${p.link || ''}`;
    default:
      return JSON.stringify(p);
  }
}

// ---------- 2. 24h eSewa expiry ----------
// Expires unpaid eSewa orders with NO submitted ref code after 24 hours.
// (Ref submission moves payment_status to 'pending_verification'; orders that
// submitted a ref are given time for manual verification and are not expired here.)
async function expireUnpaidEsewa() {
  const rows = await sql`
    UPDATE orders
    SET order_status = 'expired_unpaid', payment_status = 'expired', updated_at = now()
    WHERE payment_method = 'esewa'
      AND payment_status = 'unpaid'
      AND esewa_ref_code IS NULL
      AND created_at < now() - interval '24 hours'
      AND order_status = 'pending_approval'
    RETURNING id, order_code`;
  if (rows.length) {
    for (const r of rows) {
      await sql`
        INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
        VALUES (${r.id}, NULL, 'system', 'pending_approval', 'expired_unpaid', '24h payment window elapsed')`;
    }
    console.log(`Expired ${rows.length} unpaid eSewa order(s)`);
  }
}

// ---------- 3. OTP purge ----------
async function purgeOtps() {
  await sql`DELETE FROM otp_requests WHERE created_at < now() - interval '2 days'`;
}

const run = async () => {
  const n = await processOutbox();
  await expireUnpaidEsewa();
  await purgeOtps();
  console.log(`worker ok (outbox: ${n} processed)`);
  await sql.end();
};

run().catch((e) => {
  console.error('worker failed:', e);
  process.exit(1);
});
