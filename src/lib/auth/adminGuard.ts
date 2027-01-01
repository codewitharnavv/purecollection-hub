import 'server-only';
import { fail } from '../http';
import { getSessionUser, originOk, SessionUser, Role } from './session';

/**
 * EVERY /api/admin/* route calls this FIRST.
 * - session must be valid (live role read from users table)
 * - origin check (CSRF)
 * - role must be in allowedRoles
 * Returns either a NextResponse error or the session user.
 */
export async function requireRoles(
  req: Request,
  allowedRoles: Role[],
): Promise<{ user: SessionUser } | { error: ReturnType<typeof fail> }> {
  if (!originOk(req)) return { error: fail(403, 'Invalid request origin.') };
  const user = await getSessionUser();
  if (!user) return { error: fail(401, 'Login required.') };
  if (!allowedRoles.includes(user.role)) return { error: fail(403, 'You do not have access to this action.') };
  return { user };
}

/** Extra step-up (TOTP) gate for store_settings and refund-flag mutations. */
export async function requireStepUp(user: SessionUser, totpCode: unknown) {
  const { verifyAdminStepUp } = await import('./totp');
  if (typeof totpCode !== 'string' || !(await verifyAdminStepUp(user.userId, totpCode))) {
    return { error: fail(401, 'Security code required. Enter the 6-digit code from your authenticator app.') };
  }
  return { ok: true as const };
}
