import { NextResponse } from 'next/server';
import { getPublicEsewaInfo } from '@/lib/payments/esewa';

/** Public checkout info: eSewa number + QR only. No secrets, no admin fields. */
export async function GET() {
  const info = await getPublicEsewaInfo();
  return NextResponse.json({ ok: true, ...info });
}
