import { ok, fail } from '@/lib/http';
import { getSessionUser } from '@/lib/auth/session';

/**
 * Session probe. Returns ONLY what the client needs:
 * logged-in + phone mask. NEVER role flags or admin data.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return ok({ loggedIn: false });
  const masked = user.phoneE164.replace(/(\d{2})\d+(\d{2})$/, '$1******$2');
  return ok({ loggedIn: true, phoneMasked: masked });
}
