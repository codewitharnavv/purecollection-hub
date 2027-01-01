# Pure Collection Hub

Online storefront + minimal admin for a bedsheet store in Hetauda, Nepal.

**Stack:** Next.js 15 (App Router) · PostgreSQL · postgres.js (parameterized SQL) · Cloudflare R2-compatible storage · Cloudflare Turnstile · Telegram outbox alerts.

> **Deployment status: pre-production.** The checklist at the bottom must be completed before taking real orders.

## Quick start (dev)

1. **Install PostgreSQL** and create a database:

```bash
sudo apt install -y postgresql
```

```bash
sudo -u postgres createuser --superuser $USER
```

```bash
createdb purecollection
```

2. **Configure env:**

```bash
cp .env.example .env
```

   Edit `.env`: set `DATABASE_URL`, generate `TOTP_ENC_KEY` (`openssl rand -hex 32`), set `TURNSTILE_DEV_BYPASS=1` for local dev only.

3. **Install, migrate, seed:**

```bash
npm install
```

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

```bash
npm run db:seed-products
```

4. **Run:**

```bash
npm run dev
```

   Storefront: http://localhost:3000 · Admin: http://localhost:3000/admin (login-gated)

5. **Make yourself admin** (console-only, after logging in once via phone OTP):

```bash
npm run role -- promote +97798XXXXXXXX admin
```

6. **Worker** (outbox alerts, 24h eSewa expiry, OTP purge) — run on a cron:

```bash
npm run worker
```

## Production deployment checklist

### Required before real orders
- [ ] **Real DB** — managed Postgres (Neon/Supabase) or self-hosted with `pg_dump` cron (`scripts/backup.mjs` + `BACKUP_RCLONE_DEST` off-server)
- [ ] **HTTPS domain** — set `SITE_ORIGIN=https://yourdomain.com`; cookies auto-secure in production
- [ ] **Turnstile ON** — create a site at dash.cloudflare.com → Turnstile; fill `TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET_KEY` and **remove** `TURNSTILE_DEV_BYPASS` (SMS pumping protection depends on it)
- [ ] **SMS provider** — set `SMS_PROVIDER_URL`/`SMS_PROVIDER_KEY` (Sparrow SMS / Aakash SMS are common in Nepal) or OTPs only log to the server console
- [ ] **Console-rotate every secret** — `TOTP_ENC_KEY` fresh in production; never reuse dev values
- [ ] **Promote real admins** via `npm run role --` on the server only
- [ ] **Worker cron** — `* * * * * cd /srv/purecollection && node scripts/worker.mjs` (outbox alerts + 24h expiry)
- [ ] **Set eSewa number/QR & fees** in Admin → Settings (TOTP step-up required)
- [ ] **Legal pages reviewed** — /legal/terms, /legal/privacy, /legal/returns

### Strongly recommended
- [ ] Real product photos uploaded via Admin (pipeline: magic-byte sniff, no SVG, EXIF stripped, WebP)
- [ ] Object storage (R2/S3) configured; otherwise `uploads/` is local-disk only
- [ ] `npm run build && npm start` behind nginx/Caddy; `/api/health` for uptime monitoring
- [ ] Run `tests/prelaunch.mjs` against staging — all 49 checks must pass

## Test data cleanup (before going live)
Dev/test users (`+977981000000x`) and test orders live in the dev DB only. Before launch either drop/recreate the DB (`dropdb purecollection && createdb purecollection && npm run db:migrate && npm run db:seed`) or delete via SQL. The `db:seed-products` script is idempotent and safe to re-run.

## Architecture notes

- **Route isolation:** `/admin/*` is a separate route group; its bundle never loads for customers. The admin layout refuses to render without a live server session with `role ∈ {admin, staff}` (re-read from DB every request).
- **Money:** integer NPR everywhere; totals computed server-side only.
- **Delivery fees:** keyed by `municipality_id` + ward range — Hetauda Sub-Metropolitan wards 1–19 get the local fee; rural Makwanpur municipalities (Manahari, Bhimphedi, Indrasarowar…) fall through to the courier zone.
- **Roles:** zero HTTP endpoints can grant `staff`/`admin` — `scripts/promote.mjs` (console only) is the sole path, with audit + immediate session revocation.
- **Uploads:** magic-byte sniff, SVG rejected, `sharp` pixel-bomb guard, EXIF stripped, WebP conversion; receipts/return evidence in private prefixes behind pre-signed URLs.
- **Order snapshots:** product title, variant label, unit price, delivery charge, and full shipping address are copied onto the order at checkout and never re-read from catalog tables.
- **Notifications:** outbox pattern inside the order transaction; non-PII payloads (order code, NPR total, payment method, admin link); Telegram via worker with exponential backoff; failure never rolls back an order.

## Security notes
- Secrets live only in `.env` (git-ignored). If a token leaks, rotate it (BotFather `/revoke` for Telegram, Turnstile regen, `openssl rand -hex 32` for `TOTP_ENC_KEY`).
- All admin mutations require origin checks + live role reads; settings changes require TOTP step-up and are audited in `store_settings_audit`.
