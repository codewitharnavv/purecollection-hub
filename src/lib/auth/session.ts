import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { sql } from '../db';

export type Role = 'customer' | 'staff' | 'admin';

export interface SessionUser {
  sessionId: string;
  userId: string;
  phoneE164: string;
  role: Role; // always live-read from users table, never trusted from token
}

const STORE_COOKIE = 'pch_session';
const SESSION_TTL_DAYS = 30;

function sha256(v: string) {
  return createHash('sha256').update(v).digest('hex');
}

export function newSessionToken() {
  return randomBytes(32).toString('base64url');
}

/**
 * Create a session. For admins, caller must have verified TOTP step-up first.
 * Role snapshot is informational only; every request re-reads users.role.
 */
export async function createSession(userId: string, role: Role, meta: { ip?: string; ua?: string }) {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400_000);
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO sessions (user_id, refresh_family, token_hash, role_snapshot, device_ip, user_agent, expires_at)
    VALUES (${userId}, gen_random_uuid(), ${sha256(token)}, ${role}, ${meta.ip ?? null}, ${meta.ua ?? null}, ${expiresAt})
    RETURNING id`;
  const store = await cookies();
  store.set(STORE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', // storefront cookie; admin API routes additionally enforce Origin + Strict-equivalent checks
    path: '/',
    expires: expiresAt,
  });
  return token;
}

/** Resolve current session user. Re-reads role from users table on every call. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(STORE_COOKIE)?.value;
  if (!token) return null;
  const rows = await sql<SessionUser[]>`
    SELECT s.id AS "sessionId", u.id AS "userId", u.phone_e164 AS "phoneE164", u.role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha256(token)}
      AND s.revoked_at IS NULL AND s.expires_at > now()
    LIMIT 1`;
  if (!rows.length) return null;
  return { ...rows[0], role: rows[0].role as Role };
}

export async function destroyCurrentSession() {
  const store = await cookies();
  const token = store.get(STORE_COOKIE)?.value;
  if (token) {
    await sql`UPDATE sessions SET revoked_at = now() WHERE token_hash = ${sha256(token)}`;
  }
  store.delete(STORE_COOKIE);
}

/** Revoke every session for a user (demotion, refresh-family replay). */
export async function revokeAllSessionsForUser(userId: string) {
  await sql`UPDATE sessions SET revoked_at = now() WHERE user_id = ${userId} AND revoked_at IS NULL`;
}

/**
 * CSRF check for mutating requests: Origin/Referer must match SITE_ORIGIN.
 * Applied in addition to SameSite cookies.
 */
export function originOk(req: Request): boolean {
  const site = (process.env.SITE_ORIGIN || '').replace(/\/$/, '');
  if (!site) return true; // dev without config
  const origin = req.headers.get('origin') || req.headers.get('referer') || '';
  return origin.startsWith(site + '/') || origin === site;
}
