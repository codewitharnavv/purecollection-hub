import 'server-only';
import { sql } from './db';

/** Public-safe store info (support phone for WhatsApp/call links). No secrets. */
export async function storePhone(): Promise<string> {
  const [s] = await sql`SELECT admin_phone_e164 FROM store_settings WHERE id = 1`;
  return s?.admin_phone_e164 ?? '';
}
