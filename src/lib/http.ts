import { NextResponse } from 'next/server';
import { ConflictError } from './db';

/** Uniform JSON error responses with human-friendly messages (no stack traces). */
export function fail(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status });
}

export function ok(data: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: true, ...data });
}

export function clientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-real-ip') ||
    '0.0.0.0'
  );
}

/** Map domain errors to friendly responses. */
export function errorResponse(e: unknown) {
  if (e instanceof ConflictError) {
    return fail(409, e.message);
  }
  console.error(JSON.stringify({ event: 'unhandled_500', error: String(e) }));
  return fail(500, 'Something went wrong on our side. Please try again in a moment.');
}
