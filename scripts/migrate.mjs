// Apply SQL migrations in order from drizzle/*.sql. Run: npm run db:migrate
import 'dotenv/config';
import postgres from 'postgres';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL missing. Copy .env.example to .env first.');
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });

await sql`CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY, applied_at timestamptz DEFAULT now())`;
const applied = new Set((await sql`SELECT filename FROM schema_migrations`).map((r) => r.filename));

const dir = join(process.cwd(), 'drizzle');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
for (const f of files) {
  if (applied.has(f)) continue;
  console.log('Applying', f);
  const content = readFileSync(join(dir, f), 'utf8');
  await sql.begin(async (tx) => {
    await tx.unsafe(content);
    await tx`INSERT INTO schema_migrations (filename) VALUES (${f})`;
  });
}
console.log('Migrations up to date.');
await sql.end();
