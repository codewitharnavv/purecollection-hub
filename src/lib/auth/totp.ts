import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes, createHmac } from 'node:crypto';
import { sql } from '../db';

/**
 * TOTP (RFC 6238) for admin step-up/MFA.
 * Secrets are encrypted at rest with TOTP_ENC_KEY (AES-256-GCM).
 * No third-party dependency needed for verification.
 */

const KEY_HEX = process.env.TOTP_ENC_KEY || '';
function key(): Buffer {
  if (!KEY_HEX || KEY_HEX.length < 64) {
    throw new Error('TOTP_ENC_KEY missing or too short (need 32 bytes hex)');
  }
  return Buffer.from(KEY_HEX, 'hex');
}

function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `${iv.toString('hex')}:${c.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
}

function decryptSecret(blob: string): string {
  const [ivHex, tagHex, dataHex] = blob.split(':');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivHex, 'hex'));
  d.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([d.update(Buffer.from(dataHex, 'hex')), d.final()]).toString('utf8');
}

function base32Encode(buf: Buffer): string {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0n;
  let out = '';
  for (const b of buf) bits = (bits << 8n) | BigInt(b);
  const total = buf.length * 8;
  for (let i = 0; i < Math.floor(total / 5); i++) {
    out = alpha[Number(bits & 31n)] + out;
    bits >>= 5n;
  }
  return out;
}

function base32Decode(s: string): Buffer {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0n;
  let bitLen = 0;
  const bytes: number[] = [];
  for (const ch of s.toUpperCase()) {
    const idx = alpha.indexOf(ch);
    if (idx === -1) continue;
    bits = (bits << 5n) | BigInt(idx);
    bitLen += 5;
    if (bitLen >= 8) {
      bitLen -= 8;
      bytes.unshift(Number((bits >> BigInt(bitLen)) & 255n));
      bits &= (1n << BigInt(bitLen)) - 1n;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function otpauthUri(secret: string, label: string, issuer = 'PureCollectionHub') {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export async function enrollAdminTotp(userId: string): Promise<{ secret: string; uri: string }> {
  const secret = generateTotpSecret();
  await sql`UPDATE users SET totp_secret_enc = ${encryptSecret(secret)} WHERE id = ${userId} AND role = 'admin'`;
  const [u] = await sql<{ phone_e164: string }[]>`SELECT phone_e164 FROM users WHERE id = ${userId}`;
  return { secret, uri: otpauthUri(secret, u?.phone_e164 || 'admin') };
}

function totpAt(secret: string, counter: number): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const off = h[h.length - 1] & 0xf;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

/** Verify a 6-digit TOTP code with ±1 window drift tolerance. Constant-time-ish compare. */
export function verifyTotpCode(secret: string, code: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const counter = Math.floor(Date.now() / 30_000);
  for (const w of [0, -1, 1]) {
    const a = Buffer.from(totpAt(secret, counter + w));
    const b = Buffer.from(code);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}

function timingSafeEqual(a: Buffer, b: Buffer): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Step-up check: does this admin user have a valid TOTP enrollment? */
export async function adminHasTotp(userId: string): Promise<boolean> {
  const [u] = await sql<{ totp_secret_enc: string | null }[]>`
    SELECT totp_secret_enc FROM users WHERE id = ${userId} AND role = 'admin'`;
  return Boolean(u?.totp_secret_enc);
}

/** Verify a step-up code against the stored encrypted secret. */
export async function verifyAdminStepUp(userId: string, code: string): Promise<boolean> {
  const [u] = await sql<{ totp_secret_enc: string | null }[]>`
    SELECT totp_secret_enc FROM users WHERE id = ${userId} AND role = 'admin'`;
  if (!u?.totp_secret_enc) return false;
  return verifyTotpCode(decryptSecret(u.totp_secret_enc), code);
}

export function hashForLog(v: string): string {
  return createHash('sha256').update(v).digest('hex').slice(0, 12);
}
