import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

/** Simple health check: DB roundtrip + outbox depth. */
export async function GET() {
  try {
    const [{ now }] = await sql`SELECT now()`;
    const [{ pending }] = await sql<{ pending: number }[]>`
      SELECT count(*)::int AS pending FROM notification_jobs WHERE status = 'pending'`;
    return NextResponse.json({ ok: true, db: 'up', at: now, outboxPending: pending });
  } catch {
    return NextResponse.json({ ok: false, db: 'down' }, { status: 503 });
  }
}
