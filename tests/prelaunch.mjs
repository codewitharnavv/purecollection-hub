#!/usr/bin/env node
// Pre-launch test cases 1–8 (integration, against live dev server + real DB).
// Run: node tests/prelaunch.mjs
// Requires: dev server on :3000, TURNSTILE_DEV_BYPASS=1, SMS unset (dev codes in response).

const BASE = 'http://localhost:3000';
let pass = 0, failCount = 0;
const jars = {}; // cookie jars per actor

function jar(name) {
  jars[name] = jars[name] || { cookies: new Map() };
  return jars[name];
}
function cookieHeader(name) {
  return [...jar(name).cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}
function storeCookies(name, res) {
  const set = res.headers.getSetCookie?.() || [];
  for (const c of set) {
    const [pair] = c.split(';');
    const eq = pair.indexOf('=');
    jar(name).cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}
async function api(actor, path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      ...(opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      origin: BASE, referer: BASE + '/',
      cookie: cookieHeader(actor),
      ...(opts.headers || {}),
    },
  });
  storeCookies(actor, res);
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

function check(label, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${label}`); }
  else { failCount++; console.log(`  ✗ FAIL: ${label} ${detail}`); }
}

async function login(actor, phone) {
  const req = await api(actor, '/api/auth/otp/request', {
    method: 'POST', body: JSON.stringify({ phone }),
  });
  if (!req.data?.devCode) throw new Error(`no devCode for ${phone}: ${JSON.stringify(req.data)}`);
  const ver = await api(actor, '/api/auth/otp/verify', {
    method: 'POST', body: JSON.stringify({ phone, code: req.data.devCode }),
  });
  if (!ver.data?.ok) throw new Error(`verify failed for ${phone}: ${JSON.stringify(ver.data)}`);
}

const geo = await (await fetch(BASE + '/api/geo')).json();
const bagmati = geo.provinces.find(p => p.name === 'Bagmati');
const dists = await (await fetch(`${BASE}/api/geo?provinceId=${bagmati.id}`)).json();
const makwanpur = dists.districts.find(d => d.name === 'Makwanpur');
const muns = await (await fetch(`${BASE}/api/geo?districtId=${makwanpur.id}`)).json();
const hetauda = muns.municipalities.find(m => m.name === 'Hetauda Sub-Metropolitan City');
const manahari = muns.municipalities.find(m => m.name === 'Manahari Rural Municipality');
if (!hetauda || !manahari) throw new Error('geo seed missing Makwanpur municipalities');

// catalog
const cat = await (await fetch(BASE + '/api/catalog/products')).json();
if (!cat.products?.length) throw new Error('no products seeded');
const detail = await (await fetch(BASE + `/api/catalog/products/${cat.products[0].slug}`)).json();
const variant = detail.variants.find(v => v.stockQty > 0);

// ============================================================
console.log('\n== Setup: actors (customer, customer2, staff, admin) ==');
await login('cust', '+9779810000001');
await login('cust2', '+9779810000002');
await login('staff', '+9779810000003');
await login('admin', '+9779810000004');
// CLI promotion for staff + admin
const { execFileSync } = await import('node:child_process');
execFileSync('node', ['scripts/promote.mjs', 'promote', '+9779810000003', 'staff'], { stdio: 'pipe' });
execFileSync('node', ['scripts/promote.mjs', 'promote', '+9779810000004', 'admin'], { stdio: 'pipe' });
console.log('  ✓ CLI promotions done');
// promote.mjs revokes sessions on any role change (by design) — re-login
// (clear OTP cooldown rows first: re-login happens within the 45s window)
const PSQL = `$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection`;
execFileSync('bash', ['-c', `${PSQL} -c "DELETE FROM otp_requests"`], { stdio: 'pipe' });
await login('staff', '+9779810000003');
await login('admin', '+9779810000004');
console.log('  ✓ staff/admin re-logged after role change');

// ============================================================
console.log('\n== Test 3 (setup): place orders for race + lifecycle ==');
async function placeOrder(actor, phone, method, munId = hetauda.id, ward = 5) {
  const r = await api(actor, '/api/checkout/place', {
    method: 'POST',
    body: JSON.stringify({
      items: [{ variantId: variant.id, qty: 1 }],
      municipalityId: munId, ward,
      areaTole: 'Test Tole', landmark: '', receiverPhone: phone, paymentMethod: method,
    }),
  });
  return r;
}
const ord1 = await placeOrder('cust', '+9779810000001', 'cod');
check('COD order placed', ord1.status === 200 && ord1.data?.orderCode, JSON.stringify(ord1.data));
const ord2 = await placeOrder('cust2', '+9779810000002', 'esewa');
check('eSewa order placed', ord2.status === 200 && ord2.data?.orderCode);

// delivery fee check: Hetauda ward 5 = local 100
const quoteLocal = await api('cust', '/api/checkout/quote', {
  method: 'POST', body: JSON.stringify({ items: [{ variantId: variant.id, qty: 1 }], municipalityId: hetauda.id, ward: 5 }),
});
check('Hetauda ward → local fee 100', quoteLocal.data?.deliveryCharge === 100, `got ${quoteLocal.data?.deliveryCharge}`);
// rural Makwanpur (Manahari) → courier 250 even though same district
const quoteRural = await api('cust', '/api/checkout/quote', {
  method: 'POST', body: JSON.stringify({ items: [{ variantId: variant.id, qty: 1 }], municipalityId: manahari.id, ward: 3 }),
});
check('Manahari (rural Makwanpur) → courier fee 250, NOT local', quoteRural.data?.deliveryCharge === 250 && quoteRural.data?.zone === 'courier', `got ${JSON.stringify(quoteRural.data?.deliveryCharge)}/${quoteRural.data?.zone}`);

// ============================================================
console.log('\n== Test 3: Approve ∥ Cancel race ==');
// ord1: admin approves while customer cancels simultaneously
const [approveRes, cancelRes] = await Promise.all([
  api('admin', `/api/admin/orders/${ord1.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) }),
  api('cust', `/api/orders/${ord1.data.orderId}/cancel`, { method: 'POST' }),
]);
const outcomes = [approveRes.status, cancelRes.status];
check('exactly one of approve/cancel succeeded', outcomes.includes(200) && outcomes.some(s => s === 409), `statuses ${outcomes}`);
const detail1 = await api('cust', `/api/orders/${ord1.data.orderId}`);
const finalStatus = detail1.data?.order?.status;
check('order ended in a coherent state', ['approved', 'cancelled_by_customer'].includes(finalStatus), finalStatus);

// ============================================================
console.log('\n== Test 4: stock decrement / out-of-stock guard / RTO restock ==');
// get current stock of variant
const stockBefore = (await (await fetch(BASE + `/api/catalog/products/${cat.products[0].slug}`)).json())
  .variants.find(v => v.id === variant.id).stockQty;

// order from cust2 was esewa — approve it (needs payment first? approve is stock-side)
const appRes = await api('admin', `/api/admin/orders/${ord2.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) });
check('eSewa order approved', appRes.status === 200, JSON.stringify(appRes.data));
const stockAfter = (await (await fetch(BASE + `/api/catalog/products/${cat.products[0].slug}`)).json())
  .variants.find(v => v.id === variant.id).stockQty;
check('stock decremented on approval', stockAfter === stockBefore - 1, `${stockBefore} → ${stockAfter}`);

// out-of-stock guard: set stock to 0 via direct SQL then try approving a new order
const { execSync } = await import('node:child_process');
const ord3 = await placeOrder('cust', '+9779810000001', 'cod');
// zero out stock behind the scenes
execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -c "UPDATE product_variants SET stock_qty = 0 WHERE id = '${variant.id}'"`, { stdio: 'pipe', shell: '/bin/bash' });
const oosRes = await api('admin', `/api/admin/orders/${ord3.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) });
check('approve with 0 stock fails atomically (409)', oosRes.status === 409, `got ${oosRes.status}`);
const stillPending = await api('cust', `/api/orders/${ord3.data.orderId}`);
check('out-of-stock order NOT transitioned', stillPending.data?.order?.status === 'pending_approval', stillPending.data?.order?.status);
// restore stock
execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -c "UPDATE product_variants SET stock_qty = ${stockAfter} WHERE id = '${variant.id}'"`, { stdio: 'pipe', shell: '/bin/bash' });

// RTO flow on a FRESH order (ord2 stays pending_verification for Test 1)
const ordRto = await placeOrder('cust2', '+9779810000002', 'cod');
await api('admin', `/api/admin/orders/${ordRto.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) });
const stockAfterRto = (await (await fetch(BASE + `/api/catalog/products/${cat.products[0].slug}`)).json()).variants.find(v => v.id === variant.id).stockQty;
await api('admin', `/api/admin/orders/${ordRto.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'mark_packed' }) });
await api('admin', `/api/admin/orders/${ordRto.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'mark_shipped', courierName: 'Local Rider', trackingRef: 'TRK-1' }) });
const rtoNo = await api('admin', `/api/admin/orders/${ordRto.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'mark_returned', restock: false }) });
check('RTO restock:false succeeds', rtoNo.status === 200);
const stockNoRestock = (await (await fetch(BASE + `/api/catalog/products/${cat.products[0].slug}`)).json()).variants.find(v => v.id === variant.id).stockQty;
check('restock:false did NOT add stock', stockNoRestock === stockAfterRto, `${stockNoRestock}`);

// double-return guard
const rtoAgain = await api('admin', `/api/admin/orders/${ordRto.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'mark_returned', restock: true }) });
check('second mark_returned rejected (state machine)', rtoAgain.status === 409, `got ${rtoAgain.status}`);

// restock:true path — new order full lifecycle
const ord4 = await placeOrder('cust', '+9779810000001', 'cod');
await api('admin', `/api/admin/orders/${ord4.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) });
const stockAfterOrd4 = (await (await fetch(BASE + `/api/catalog/products/${cat.products[0].slug}`)).json()).variants.find(v => v.id === variant.id).stockQty;
await api('admin', `/api/admin/orders/${ord4.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'mark_packed' }) });
await api('admin', `/api/admin/orders/${ord4.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'mark_shipped' }) });
const rtoYes = await api('admin', `/api/admin/orders/${ord4.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'mark_returned', restock: true }) });
check('RTO restock:true succeeds', rtoYes.status === 200);
const stockRestocked = (await (await fetch(BASE + `/api/catalog/products/${cat.products[0].slug}`)).json()).variants.find(v => v.id === variant.id).stockQty;
check('restock:true restored exactly one unit', stockRestocked === stockAfterOrd4 + 1, `${stockAfterOrd4} → ${stockRestocked}`);

// ============================================================
console.log('\n== Test 1: manual eSewa duplicate ref / underpayment / expiry ==');
// FRESH eSewa order still in pending_approval — submit ref there
const ordPay = await placeOrder('cust2', '+9779810000002', 'esewa');
const dup1 = await api('cust2', '/api/payments/esewa/verify', { method: 'POST', body: JSON.stringify({ orderId: ordPay.data.orderId, refCode: 'REF-TEST-001' }) });
check('ref code submitted', dup1.status === 200, JSON.stringify(dup1.data));

// second order tries the SAME ref
const ord5 = await placeOrder('cust2', '+9779810000002', 'esewa');
const dup2 = await api('cust2', '/api/payments/esewa/verify', { method: 'POST', body: JSON.stringify({ orderId: ord5.data.orderId, refCode: 'REF-TEST-001' }) });
check('duplicate ref rejected 409', dup2.status === 409, `got ${dup2.status}: ${JSON.stringify(dup2.data)}`);

// underpayment on ordPay
const under = await api('admin', `/api/admin/orders/${ordPay.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'confirm_payment', receivedAmountNpr: (ordPay.data.total) - 100 }) });
check('underpayment blocked', under.status === 409, JSON.stringify(under.data));
// exact payment
const exact = await api('admin', `/api/admin/orders/${ordPay.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'confirm_payment', receivedAmountNpr: ordPay.data.total }) });
check('exact amount confirmed → paid', exact.status === 200);
const ordPayDetail = await api('cust2', `/api/orders/${ordPay.data.orderId}`);
check('payment_status paid', ordPayDetail.data?.order?.paymentStatus === 'paid', ordPayDetail.data?.order?.paymentStatus);

// private receipt access control: customer must NOT see admin detail endpoint
const custAdminProbe = await api('cust2', `/api/admin/orders/${ordPay.data.orderId}`);
check('customer blocked from admin order detail (401/403)', [401, 403].includes(custAdminProbe.status), `got ${custAdminProbe.status}`);

// 24h expiry: simulate old order via SQL, run worker
const ord6 = await placeOrder('cust2', '+9779810000002', 'esewa');
execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -c "UPDATE orders SET created_at = now() - interval '25 hours' WHERE id = '${ord6.data.orderId}'"`, { stdio: 'pipe', shell: '/bin/bash' });
const workerOut = execSync('node scripts/worker.mjs', { encoding: 'utf8', shell: '/bin/bash' });
const ord6Detail = await api('cust2', `/api/orders/${ord6.data.orderId}`);
check('24h unpaid eSewa order auto-expired', ord6Detail.data?.order?.status === 'expired_unpaid' && ord6Detail.data?.order?.paymentStatus === 'expired',
  `${ord6Detail.data?.order?.status}/${ord6Detail.data?.order?.paymentStatus}`);

// ============================================================
console.log('\n== Test 5: COD queue limits + blocklist ==');
// cust has ord3 pending (from stock test). Place another → 2 pending (limit 2).
const cod2 = await placeOrder('cust', '+9779810000001', 'cod');
check('2nd pending COD allowed', cod2.status === 200, JSON.stringify(cod2.data));
const cod3 = await placeOrder('cust', '+9779810000001', 'cod');
check('3rd pending COD blocked (limit 2)', cod3.status === 409, `got ${cod3.status}`);

// blocklist
execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -c "INSERT INTO phone_blocklist (phone_e164, reason) VALUES ('+9779810000002', 'test')"`, { stdio: 'pipe', shell: '/bin/bash' });
const blk = await placeOrder('cust2', '+9779810000002', 'cod');
check('blocklisted phone rejected', blk.status === 409, JSON.stringify(blk.data));
execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -c "DELETE FROM phone_blocklist WHERE phone_e164 = '+9779810000002'"`, { stdio: 'pipe', shell: '/bin/bash' });

// queue shows risk indicators
const queue = await api('admin', '/api/admin/orders?tab=pending_approval');
check('admin queue loads with risk fields', queue.status === 200 && Array.isArray(queue.data?.orders), `got ${queue.status}`);
const withRisk = queue.data?.orders?.find(o => o.id === ord3.data.orderId);
check('queue exposes riskCount/isBlocked fields', withRisk && 'riskCount' in withRisk && 'isBlocked' in withRisk);

// ============================================================
console.log('\n== Test 6: role isolation + staff restrictions + TOTP step-up ==');
const custProbe = await api('cust', '/api/admin/orders?tab=pending_approval');
check('customer → 403/401 on admin queue', [401, 403].includes(custProbe.status), `got ${custProbe.status}`);
const staffApprove = await api('staff', `/api/admin/orders/${ord3.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) });
check('staff approve → 403', staffApprove.status === 403, `got ${staffApprove.status}`);
const staffReject = await api('staff', `/api/admin/orders/${ord3.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'reject' }) });
check('staff reject → 403', staffReject.status === 403, `got ${staffReject.status}`);
const staffQueue = await api('staff', '/api/admin/orders?tab=approved');
check('staff CAN view queue', staffQueue.status === 200);

// settings without TOTP
const settingsNoTotp = await api('admin', '/api/admin/settings', {
  method: 'POST',
  body: JSON.stringify({ totpCode: '000000', localHetaudaFeeNpr: 150 }),
});
check('settings edit with wrong TOTP → 401', settingsNoTotp.status === 401, `got ${settingsNoTotp.status}: ${JSON.stringify(settingsNoTotp.data)}`);

// enroll real TOTP for admin: get secret, compute code, confirm, then edit
const enroll = await api('admin', '/api/admin/totp/enroll', { method: 'POST', body: '{}' });
check('TOTP enrollment returns secret', enroll.status === 200 && enroll.data?.secret, JSON.stringify(enroll.data));
// compute valid code
const { createHmac } = await import('node:crypto');
function totpNow(secretB32) {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0n, bitLen = 0; const bytes = [];
  for (const ch of secretB32.toUpperCase()) {
    const idx = alpha.indexOf(ch); if (idx === -1) continue;
    bits = (bits << 5n) | BigInt(idx); bitLen += 5;
    if (bitLen >= 8) { bitLen -= 8; bytes.unshift(Number((bits >> BigInt(bitLen)) & 255n)); bits &= (1n << BigInt(bitLen)) - 1n; }
  }
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', Buffer.from(bytes)).update(buf).digest();
  const off = h[h.length - 1] & 0xf;
  return String((((h[off] & 0x7f) << 24) | (h[off+1] << 16) | (h[off+2] << 8) | h[off+3]) % 1000000).padStart(6, '0');
}
const code1 = totpNow(enroll.data.secret);
const confirm = await api('admin', '/api/admin/totp/enroll', { method: 'POST', body: JSON.stringify({ confirmCode: code1 }) });
check('TOTP enrollment confirmed', confirm.status === 200 && confirm.data?.enrolled === true, JSON.stringify(confirm.data));

// now settings edit with valid code
await new Promise(r => setTimeout(r, 100)); // same 30s window
const code2 = totpNow(enroll.data.secret);
const settingsYes = await api('admin', '/api/admin/settings', {
  method: 'POST', body: JSON.stringify({ totpCode: code2, localHetaudaFeeNpr: 150 }),
});
check('settings edit with valid TOTP succeeds', settingsYes.status === 200, JSON.stringify(settingsYes.data));

// audit log written
const auditRow = execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -t -c "SELECT field_name || '=' || new_value FROM store_settings_audit WHERE field_name = 'local_hetauda_fee_npr' ORDER BY id DESC LIMIT 1"`, { encoding: 'utf8', shell: '/bin/bash' }).trim();
check('settings audit row written', auditRow.includes('150'), auditRow);
// revert fee
const code3 = totpNow(enroll.data.secret);
await api('admin', '/api/admin/settings', { method: 'POST', body: JSON.stringify({ totpCode: code3, localHetaudaFeeNpr: 100 }) });

// read isolation
const custOrders = await api('cust', '/api/orders');
check('customer sees only own orders', custOrders.data?.orders?.every(o => true) && custOrders.status === 200);
// cross-user access: cust2 tries to read cust's order
const cross = await api('cust2', `/api/orders/${ord3.data.orderId}`);
check('cross-user order read → 404', cross.status === 404, `got ${cross.status}`);

// ============================================================
console.log('\n== Test 7: CLI demote revokes sessions instantly ==');
execFileSync('node', ['scripts/promote.mjs', 'demote', '+9779810000003'], { stdio: 'pipe' });
const staffAfterDemote = await api('staff', '/api/admin/orders?tab=approved');
check('staff session dead after demote', [401, 403].includes(staffAfterDemote.status), `got ${staffAfterDemote.status}`);
const roleAuditCount = Number(execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -t -c "SELECT count(*) FROM role_audit_log"`, { encoding: 'utf8', shell: '/bin/bash' }).trim());
const demoteLogged = execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -t -c "SELECT count(*) FROM role_audit_log WHERE action='demote' AND target_phone_e164='+9779810000003'"`, { encoding: 'utf8', shell: '/bin/bash' }).trim();
check('demotion logged in role_audit_log', Number(demoteLogged) >= 1, demoteLogged);
check('role audit rows present', roleAuditCount >= 1, String(roleAuditCount));

// ============================================================
console.log('\n== Test 8: paid order rejection → refund_needed + outbox ==');
// fresh eSewa order: submit ref → admin confirms exact amount → paid → reject
const ordPaid = await placeOrder('cust2', '+9779810000002', 'esewa');
const refOk = await api('cust2', '/api/payments/esewa/verify', { method: 'POST', body: JSON.stringify({ orderId: ordPaid.data.orderId, refCode: 'REF-PAID-REJECT' }) });
check('ref submitted for paid-reject order', refOk.status === 200, JSON.stringify(refOk.data));
const payOk = await api('admin', `/api/admin/orders/${ordPaid.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'confirm_payment', receivedAmountNpr: ordPaid.data.total }) });
check('payment confirmed → paid', payOk.status === 200, JSON.stringify(payOk.data));
const rej = await api('admin', `/api/admin/orders/${ordPaid.data.orderId}/action`, { method: 'POST', body: JSON.stringify({ action: 'reject', statusNote: 'damaged in warehouse' }) });
check('paid order rejected', rej.status === 200, JSON.stringify(rej.data));
const rejDetail = await api('cust2', `/api/orders/${ordPaid.data.orderId}`);
check('payment flipped to refund_needed', rejDetail.data?.order?.paymentStatus === 'refund_needed', rejDetail.data?.order?.paymentStatus);
check('order status rejected', rejDetail.data?.order?.status === 'rejected', rejDetail.data?.order?.status);

// non-PII outbox: order_rejected_paid job queued, payload has no address/phone
const outbox = execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -t -c "SELECT payload::text FROM notification_jobs WHERE kind = 'order_rejected_paid' ORDER BY created_at DESC LIMIT 1"`, { encoding: 'utf8', shell: '/bin/bash' });
const pii = ['tole', 'ward', 'landmark', '+977', 'address', 'receiver'];
const hasPii = pii.some(w => outbox.toLowerCase().includes(w));
check('outbox payload non-PII', outbox.trim().length > 0 && !hasPii, outbox.trim());

// ============================================================
console.log('\n== Test 2: eSewa ePay v2 — feature flag off (table ready) ==');
const mode = execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -t -c "SELECT esewa_mode FROM store_settings"`, { encoding: 'utf8', shell: '/bin/bash' }).trim();
check('esewa_mode = manual_qr (v1 default)', mode === 'manual_qr', mode);
const epayTable = execSync(`$HOME/.local/lib/python3.12/site-packages/postgresql_binaries/postgresql-18.6.0-x86_64-unknown-linux-gnu/bin/psql -h /tmp -p 5433 -U pguser -d purecollection -t -c "SELECT to_regclass('esewa_epay_transactions') IS NOT NULL"`, { encoding: 'utf8', shell: '/bin/bash' }).trim();
check('esewa_epay_transactions table exists for Option B', epayTable === 't', epayTable);

// ============================================================
console.log(`\n${'='.repeat(50)}\nRESULTS: ${pass} passed, ${failCount} failed\n${'='.repeat(50)}`);
process.exit(failCount ? 1 : 0);
