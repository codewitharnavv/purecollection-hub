import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Vercel Cron entrypoint for the outbox/expiry worker.
 * Shares the same jobs as scripts/worker.mjs. Protected by WORKER_SECRET
 * (Authorization: Bearer <secret>), which Vercel Cron sends automatically
 * when CRON_SECRET is configured — set WORKER_SECRET to the same value.
 */

// ---- 1. Notification outbox (Telegram; CallMeBot if configured) ----
function formatMessage(kind: string, payload: any): string {
  const p = payload || {};
  switch (kind) {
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
      const text = formatMessage(job.kind, job.payload);
      let sent = false;
      if (process.env.CALLMEBOT_PHONE && process.env.CALLMEBOT_APIKEY) {
        const url =
          `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(process.env.CALLMEBOT_PHONE)}` +
          `&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(process.env.CALLMEBOT_APIKEY)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`callmebot ${res.status}`);
        sent = true;
      }
      if (!sent && process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
        const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text, link_preview_options: { is_disabled: true } }),
        });
        if (!res.ok) throw new Error(`telegram ${res.status}`);
        sent = true;
      }
      if (!sent) console.log(`[outbox] ${job.kind}:`, JSON.stringify(job.payload));
      await sql`UPDATE notification_jobs SET status = 'sent', sent_at = now() WHERE id = ${job.id}`;
    } catch (e) {
      const dead = job.attempts >= 8;
      await sql`UPDATE notification_jobs SET status = ${dead ? 'dead' : 'pending'} WHERE id = ${job.id}`;
      console.error(JSON.stringify({ event: 'notification_failed', id: job.id, error: String(e) }));
    }
  }
  return jobs.length;
}

// ---- 2. 24h eSewa expiry ----
async function expireUnpaidEsewa() {
  const rows = await sql`
    UPDATE orders
    SET order_status = 'expired_unpaid', payment_status = 'expired', updated_at = now()
    WHERE payment_method = 'esewa'
      AND payment_status = 'unpaid'
      AND esewa_ref_code IS NULL
      AND created_at < now() - interval '24 hours'
      AND order_status = 'pending_approval'
    RETURNING id`;
  for (const r of rows) {
    await sql`
      INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
      VALUES (${r.id}, NULL, 'system', 'pending_approval', 'expired_unpaid', '24h payment window elapsed')`;
  }
  return rows.length;
}

// ---- 3. OTP purge ----
async function purgeOtps() {
  await sql`DELETE FROM otp_requests WHERE created_at < now() - interval '2 days'`;
}

export async function GET(req: NextRequest) {
  const secret = process.env.WORKER_SECRET;
  const auth = req.headers.get('authorization') || '';
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const outbox = await processOutbox();
    const expired = await expireUnpaidEsewa();
    await purgeOtps();
    return NextResponse.json({ ok: true, outbox, expired });
  } catch (e) {
    console.error(JSON.stringify({ event: 'cron_worker_error', error: String(e) }));
    return NextResponse.json({ ok: false, error: 'Worker failed' }, { status: 500 });
  }
}
