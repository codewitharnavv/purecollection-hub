import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

/** Public geo data for checkout cascades: provinces → districts → municipalities. */
export async function GET(req: NextRequest) {
  const districtId = req.nextUrl.searchParams.get('districtId');
  const provinceId = req.nextUrl.searchParams.get('provinceId');

  if (districtId) {
    const rows = await sql`
      SELECT id, name, kind FROM municipalities WHERE district_id = ${Number(districtId)} ORDER BY name`;
    return NextResponse.json({ ok: true, municipalities: rows });
  }
  if (provinceId) {
    const rows = await sql`
      SELECT id, name FROM districts WHERE province_id = ${Number(provinceId)} ORDER BY name`;
    return NextResponse.json({ ok: true, districts: rows });
  }
  const rows = await sql`SELECT id, name FROM provinces ORDER BY id`;
  return NextResponse.json({ ok: true, provinces: rows });
}
