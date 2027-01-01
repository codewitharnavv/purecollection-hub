import { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, ok, clientIp, errorResponse } from '@/lib/http';
import { normalizePhoneE164 } from '@/lib/phone';
import { verifyOtp } from '@/lib/auth/otp';
import { createSession } from '@/lib/auth/session';

const Body = z.object({
  phone: z.string().min(6).max(20),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return fail(400, 'Enter the 6-digit code from the SMS.');
    const phone = normalizePhoneE164(parsed.data.phone);
    if (!phone) return fail(400, 'Invalid phone number.');

    const result = await verifyOtp(phone, parsed.data.code);
    if (!result.ok) {
      switch (result.reason) {
        case 'expired':
          return fail(410, 'That code has expired. Tap “Resend code” to get a new one.');
        case 'too_many_attempts':
          return fail(429, 'Too many wrong attempts. Request a new code to continue.');
        case 'no_request':
          return fail(400, 'No active code. Please request one first.');
        default:
          return fail(401, 'Wrong code. Please check the SMS and try again.');
      }
    }

    await createSession(result.userId, 'customer', {
      ip: clientIp(req),
      ua: req.headers.get('user-agent') || undefined,
    });
    return ok({ isNewUser: result.isNewUser });
  } catch (e) {
    return errorResponse(e);
  }
}
