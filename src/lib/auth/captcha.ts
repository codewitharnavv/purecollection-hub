import 'server-only';

/**
 * Cloudflare Turnstile verification — called BEFORE any OTP SMS send.
 * Keys live only in env. Dev bypass only when TURNSTILE_DEV_BYPASS=1.
 */
export async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  if (process.env.TURNSTILE_DEV_BYPASS === '1') return true;
  if (!process.env.TURNSTILE_SECRET_KEY) {
    console.error('Turnstile secret not configured — refusing OTP send');
    return false;
  }
  if (!token) return false;
  try {
    const body = new URLSearchParams({
      secret: process.env.TURNSTILE_SECRET_KEY,
      response: token,
      remoteip: ip,
    });
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    });
    const data = (await res.json()) as { success: boolean };
    return data.success === true;
  } catch (e) {
    console.error(JSON.stringify({ event: 'turnstile_error', error: String(e) }));
    return false;
  }
}
