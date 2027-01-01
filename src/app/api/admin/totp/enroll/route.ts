import { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, ok, errorResponse } from '@/lib/http';
import { requireRoles } from '@/lib/auth/adminGuard';
import { enrollAdminTotp, verifyAdminStepUp } from '@/lib/auth/totp';

const Body = z.object({ confirmCode: z.string().regex(/^\d{6}$/).optional() });

/**
 * TOTP enrollment (admin only). Returns secret + otpauth URI once;
 * a follow-up POST with confirmCode verifies and completes enrollment.
 */
export async function POST(req: NextRequest) {
  try {
    const guard = await requireRoles(req, ['admin']);
    if ('error' in guard) return guard.error;
    const admin = guard.user;

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (parsed.success && parsed.data.confirmCode) {
      const valid = await verifyAdminStepUp(admin.userId, parsed.data.confirmCode);
      if (!valid) return fail(401, 'Wrong code — enrollment not completed. Try again.');
      return ok({ enrolled: true });
    }

    const { secret, uri } = await enrollAdminTotp(admin.userId);
    return ok({ secret, uri });
  } catch (e) {
    return errorResponse(e);
  }
}
