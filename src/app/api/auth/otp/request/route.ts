import { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, ok, clientIp, errorResponse } from '@/lib/http';
import { normalizePhoneE164 } from '@/lib/phone';
import { requestOtp } from '@/lib/auth/otp';
import { verifyTurnstile } from '@/lib/auth/captcha';

const Body = z.object({
  phone: z.string().min(6).max(20),
  turnstileToken: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return fail(400, 'Please enter a valid phone number.');
    const phone = normalizePhoneE164(parsed.data.phone);
    if (!phone) return fail(400, 'Please enter a valid Nepali mobile number (e.g., 98XXXXXXXX).');

    // CAPTCHA before ANY SMS send — SMS pumping protection
    const human = await verifyTurnstile(parsed.data.turnstileToken || '', clientIp(req));
    if (!human) return fail(429, 'Verification failed. Please wait a moment and try again.');

    const result = await requestOtp(phone, clientIp(req));
    if (!result.ok) {
      if (result.reason === 'cooldown')
        return fail(429, `Please wait ${result.resendAfter}s before requesting another code.`, {
          resendAfter: result.resendAfter,
        });
      if (result.reason === 'rate_limited')
        return fail(429, 'Too many code requests. Please try again in an hour.');
      return fail(400, 'This phone number cannot receive login codes. Contact us on WhatsApp for help.');
    }
    return ok({ resendAfter: result.resendAfter, devCode: result.devCode });
  } catch (e) {
    return errorResponse(e);
  }
}
