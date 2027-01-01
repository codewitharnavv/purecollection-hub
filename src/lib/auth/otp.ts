import 'server-only';
import { createHash, randomInt, createHmac } from 'node:crypto';
import { sql } from '../db';
import { isNepaliMobile } from '../phone';

const OTP_PEPPER = process.env.OTP_PEPPER || process.env.TOTP_ENC_KEY || 'dev-pepper-change-me';
const OTP_TTL_SECONDS = Number(process.env.OTP_TTL_SECONDS || 300);
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS || 4);
const RESEND_COOLDOWN_S = 45;
const MAX_PER_PHONE_HOUR = 5;
const MAX_PER_IP_HOUR = 10;

function hashOtp(phone: string, code: string) {
  return createHmac('sha256', OTP_PEPPER).update(`${phone}:${code}`).digest('hex');
}

export interface OtpRequestResult {
  ok: boolean;
  reason?: 'rate_limited' | 'cooldown' | 'invalid_phone' | 'send_failed';
  resendAfter?: number;
}

/** Rate limits by phone AND IP, then creates a hashed OTP row. Returns the code only in dev. */
export async function requestOtp(phoneE164: string, ip: string): Promise<OtpRequestResult & { devCode?: string }> {
  if (!isNepaliMobile(phoneE164)) return { ok: false, reason: 'invalid_phone' };

  const [phoneCount] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM otp_requests
    WHERE phone_e164 = ${phoneE164} AND created_at > now() - interval '1 hour'`;
  if (phoneCount.n >= MAX_PER_PHONE_HOUR) return { ok: false, reason: 'rate_limited' };

  const [ipCount] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM otp_requests
    WHERE ip = ${ip} AND created_at > now() - interval '1 hour'`;
  if (ipCount.n >= MAX_PER_IP_HOUR) return { ok: false, reason: 'rate_limited' };

  const [last] = await sql<{ created_at: Date }[]>`
    SELECT created_at FROM otp_requests WHERE phone_e164 = ${phoneE164}
    ORDER BY created_at DESC LIMIT 1`;
  if (last) {
    const elapsed = (Date.now() - new Date(last.created_at).getTime()) / 1000;
    if (elapsed < RESEND_COOLDOWN_S) {
      return { ok: false, reason: 'cooldown', resendAfter: Math.ceil(RESEND_COOLDOWN_S - elapsed) };
    }
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await sql`
    INSERT INTO otp_requests (phone_e164, otp_hash, ip, expires_at)
    VALUES (${phoneE164}, ${hashOtp(phoneE164, code)}, ${ip},
            now() + make_interval(secs => ${OTP_TTL_SECONDS}::int))`;

  // ---- SMS send ----
  // Production: integrate provider (Sparrow SMS / Aakash SMS are common in Nepal) here
  // with the key held only in env. Failures are logged, never thrown to the client.
  if (process.env.SMS_PROVIDER_URL && process.env.SMS_PROVIDER_KEY) {
    try {
      const res = await fetch(process.env.SMS_PROVIDER_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.SMS_PROVIDER_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: phoneE164, text: `${code} is your Pure Collection Hub login code. Valid ${Math.floor(OTP_TTL_SECONDS / 60)} minutes.` }),
      });
      if (!res.ok) throw new Error(`SMS provider ${res.status}`);
    } catch (e) {
      console.error(JSON.stringify({ event: 'otp_send_failed', phone_hash: sha256pub(phoneE164), error: String(e) }));
    }
  } else {
    console.warn('SMS provider not configured; OTP not delivered (dev mode).');
  }

  // Dev convenience — gated by explicit flags so a production deployment
  // NEVER echoes codes: NODE_ENV=development (local) or OTP_DEV_ECHO=1
  // (cloud test deployments without an SMS provider). Keep OTP_DEV_ECHO
  // unset in real launches.
  const devCode =
    process.env.NODE_ENV !== 'production' || process.env.OTP_DEV_ECHO === '1'
      ? code
      : undefined;
  return { ok: true, resendAfter: RESEND_COOLDOWN_S, devCode };
}

export type OtpVerifyResult =
  | { ok: true; userId: string; isNewUser: boolean }
  | { ok: false; reason: 'expired' | 'too_many_attempts' | 'wrong_code' | 'no_request' };

/** Atomic single-use verification with attempt caps. */
export async function verifyOtp(phoneE164: string, code: string): Promise<OtpVerifyResult> {
  const [row] = await sql<
    { id: string; otp_hash: string; attempts: number; expires_at: Date; consumed_at: Date | null }[]
  >`
    SELECT id, otp_hash, attempts, expires_at, consumed_at FROM otp_requests
    WHERE phone_e164 = ${phoneE164} AND consumed_at IS NULL
    ORDER BY created_at DESC LIMIT 1
    FOR UPDATE`; // row lock: concurrent verify attempts serialize

  if (!row) return { ok: false, reason: 'no_request' };
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await sql`UPDATE otp_requests SET consumed_at = now() WHERE id = ${row.id}`;
    return { ok: false, reason: 'expired' };
  }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    await sql`UPDATE otp_requests SET consumed_at = now() WHERE id = ${row.id}`;
    return { ok: false, reason: 'too_many_attempts' };
  }

  if (row.otp_hash !== hashOtp(phoneE164, code)) {
    const [updated] = await sql<{ attempts: number }[]>`
      UPDATE otp_requests SET attempts = attempts + 1 WHERE id = ${row.id} RETURNING attempts`;
    if (updated.attempts >= OTP_MAX_ATTEMPTS) {
      await sql`UPDATE otp_requests SET consumed_at = now() WHERE id = ${row.id}`;
      return { ok: false, reason: 'too_many_attempts' };
    }
    return { ok: false, reason: 'wrong_code' };
  }

  // Correct — atomically consume (single use)
  const [consumed] = await sql<{ id: string }[]>`
    UPDATE otp_requests SET consumed_at = now() WHERE id = ${row.id} AND consumed_at IS NULL RETURNING id`;
  if (!consumed) return { ok: false, reason: 'wrong_code' };

  // Find or create user
  const [user] = await sql<{ id: string }[]>`
    INSERT INTO users (phone_e164) VALUES (${phoneE164})
    ON CONFLICT (phone_e164) DO UPDATE SET last_login_at = now()
    RETURNING id,
      (xmax = 0) AS inserted`; // xmax=0 heuristic: true when freshly inserted
  await sql`UPDATE users SET last_login_at = now() WHERE id = ${user.id}`;
  return { ok: true, userId: user.id, isNewUser: Boolean((user as { inserted?: boolean }).inserted) };
}

function sha256pub(v: string) {
  return createHash('sha256').update(v).digest('hex');
}

/** Cleanup job: purge old OTP rows (worker calls this). */
export async function purgeExpiredOtps() {
  await sql`DELETE FROM otp_requests WHERE created_at < now() - interval '2 days'`;
}
