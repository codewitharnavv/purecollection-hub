import { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, ok, errorResponse } from '@/lib/http';
import { getSessionUser, originOk } from '@/lib/auth/session';
import { submitEsewaRef } from '@/lib/payments/esewa';
import { processProductImage, putObject } from '@/lib/storage';

const Body = z.object({
  orderId: z.string().uuid(),
  refCode: z.string().trim().min(4).max(40),
});

/**
 * Manual QR: customer submits the eSewa transaction reference code + optional
 * receipt screenshot (stored PRIVATELY). Duplicate ref codes → friendly 409.
 */
export async function POST(req: NextRequest) {
  try {
    if (!originOk(req)) return fail(403, 'Invalid request origin.');
    const user = await getSessionUser();
    if (!user) return fail(401, 'Login required.');

    let receiptKey: string | null = null;
    let bodyData: any;
    if (req.headers.get('content-type')?.includes('multipart/form-data')) {
      const form = await req.formData();
      bodyData = {
        orderId: form.get('orderId'),
        refCode: form.get('refCode'),
      };
      const receipt = form.get('receipt');
      if (receipt && receipt instanceof File && receipt.size > 0) {
        const buf = Buffer.from(await receipt.arrayBuffer());
        const processed = await processProductImage(buf, 'receipt');
        await putObject(processed.storageKey, processed.bytes, processed.contentType);
        receiptKey = processed.storageKey;
      }
    } else {
      bodyData = await req.json();
    }

    const parsed = Body.safeParse(bodyData);
    if (!parsed.success) return fail(400, 'Enter the eSewa transaction reference code from your app.');

    const result = await submitEsewaRef(parsed.data.orderId, user.userId, parsed.data.refCode, receiptKey);
    if (!result.ok) {
      if (result.reason === 'duplicate_ref')
        return fail(409, 'This transaction code has already been used. Please check your eSewa app for the correct reference number.');
      return fail(409, 'Payment details can only be submitted while the order is awaiting approval.');
    }
    return ok({ submitted: true });
  } catch (e) {
    return errorResponse(e);
  }
}
