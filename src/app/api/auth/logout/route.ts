import { ok, errorResponse, fail } from '@/lib/http';
import { destroyCurrentSession, originOk } from '@/lib/auth/session';

export async function POST(req: Request) {
  try {
    if (!originOk(req)) return fail(403, 'Invalid request origin.');
    await destroyCurrentSession();
    return ok();
  } catch (e) {
    return errorResponse(e);
  }
}
