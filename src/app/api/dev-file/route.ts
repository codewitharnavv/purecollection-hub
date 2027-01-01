import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/**
 * DEV-ONLY local file serving for uploads/ when S3 isn't configured.
 * Path traversal guarded. In production with S3 configured this route is unused.
 */
export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get('key') || '';
  const base = resolve(process.cwd(), 'uploads');
  const full = resolve(base, key);
  if (!full.startsWith(base + '/') || !/\.(webp|jpg|png)$/.test(full)) {
    return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  }
  try {
    const data = await readFile(full);
    return new NextResponse(new Uint8Array(data), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  }
}
