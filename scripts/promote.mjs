#!/usr/bin/env node
// CONSOLE-ONLY role management. No HTTP endpoint may ever do this.
// Usage:
//   node scripts/promote.mjs promote +97798XXXXXXXX admin
//   node scripts/promote.mjs demote +97798XXXXXXXX
// Requires SSH/console access to the server.
import 'dotenv/config';
import postgres from 'postgres';
import { hostname, userInfo } from 'node:os';

const [, , action, phone, role] = process.argv;
if (!phone || !['promote', 'demote'].includes(action)) {
  console.error('Usage: node scripts/promote.mjs <promote|demote> <phone-e164> [customer|staff|admin]');
  process.exit(1);
}
if (action === 'promote' && !['customer', 'staff', 'admin'].includes(role)) {
  console.error('Role must be customer, staff, or admin');
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL missing');
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });

const normalized = phone.startsWith('+') ? phone : '+977' + phone.replace(/^0/, '');

await sql.begin(async (tx) => {
  const [user] = await tx`SELECT id, role FROM users WHERE phone_e164 = ${normalized} FOR UPDATE`;
  if (!user) {
    console.error(`No user found for ${normalized}. They must log in once first (creates the account).`);
    process.exit(1);
  }

  const newRole = action === 'demote' ? 'customer' : role;
  if (user.role === newRole) {
    console.log(`${normalized} is already ${newRole}. No change.`);
    process.exit(0);
  }

  await tx`UPDATE users SET role = ${newRole} WHERE id = ${user.id}`;

  // Immediate session revocation — a demoted admin is locked out instantly
  const revoked = await tx`
    UPDATE sessions SET revoked_at = now()
    WHERE user_id = ${user.id} AND revoked_at IS NULL RETURNING id`;
  if (action === 'demote') {
    await tx`UPDATE users SET totp_secret_enc = NULL WHERE id = ${user.id} AND ${newRole} <> 'admin'`;
  }

  const operator = `${userInfo().username}@${hostname()}`;
  await tx`
    INSERT INTO role_audit_log (target_phone_e164, action, new_role, operator)
    VALUES (${normalized}, ${action}, ${newRole}, ${operator})`;

  console.log(`✓ ${normalized}: ${user.role} → ${newRole}`);
  console.log(`  revoked ${revoked.length} active session(s)`);
  console.log(`  logged to role_audit_log`);
});
await sql.end();
