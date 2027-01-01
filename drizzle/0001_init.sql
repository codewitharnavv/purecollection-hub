-- Pure Collection Hub — initial schema
-- All money columns are INTEGER NPR (paisa-free; NPR has no practical subunit in use).

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- gen_random_uuid()

-- ============ USERS / AUTH ============

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164    text NOT NULL UNIQUE,  -- normalized +977XXXXXXXXXX
  role          text NOT NULL DEFAULT 'customer'
                  CHECK (role IN ('customer','staff','admin')),
  totp_secret_enc text,                 -- encrypted TOTP secret (admins only), null otherwise
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE sessions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_family uuid NOT NULL,          -- rotation family for reuse detection
  token_hash     text NOT NULL,          -- sha256 of opaque session token
  role_snapshot  text NOT NULL,          -- informational; live role always read from users
  device_ip      text,
  user_agent     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  revoked_at     timestamptz
);
CREATE INDEX idx_sessions_token ON sessions(token_hash);
CREATE INDEX idx_sessions_family ON sessions(refresh_family);

CREATE TABLE otp_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164    text NOT NULL,
  otp_hash      text NOT NULL,           -- sha256(otp + pepper), never plaintext
  attempts      int NOT NULL DEFAULT 0,
  consumed_at   timestamptz,
  ip            text,
  expires_at    timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_otp_phone_time ON otp_requests(phone_e164, created_at DESC);
CREATE INDEX idx_otp_ip_time ON otp_requests(ip, created_at DESC);

-- ============ GEO (Nepal) ============

CREATE TABLE provinces (
  id   serial PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE districts (
  id          serial PRIMARY KEY,
  province_id int NOT NULL REFERENCES provinces(id),
  name        text NOT NULL,
  UNIQUE (province_id, name)
);

CREATE TABLE municipalities (
  id          serial PRIMARY KEY,
  district_id int NOT NULL REFERENCES districts(id),
  name        text NOT NULL,
  kind        text NOT NULL
    CHECK (kind IN ('sub_metropolitan','metropolitan','municipality','rural_municipality')),
  UNIQUE (district_id, name)
);

-- ============ DELIVERY ============

CREATE TABLE delivery_zones (
  id              serial PRIMARY KEY,
  municipality_id int REFERENCES municipalities(id), -- NULL = fallback courier zone
  ward_from       int,
  ward_to         int,
  fee_npr         int NOT NULL CHECK (fee_npr >= 0),
  is_active       boolean NOT NULL DEFAULT true
);
-- Hetauda Sub-Metropolitan specific wards match (municipality_id, ward range);
-- other municipalities fall through to the fallback zone (municipality_id IS NULL).

-- ============ STORE SETTINGS ============

CREATE TABLE store_settings (
  id                          int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  esewa_number                text,          -- eSewa receiver number
  esewa_qr_asset_url          text,          -- public asset URL of QR (WebP)
  admin_phone_e164            text NOT NULL,
  local_hetauda_fee_npr       int NOT NULL CHECK (local_hetauda_fee_npr >= 0),
  outside_valley_fee_npr      int NOT NULL CHECK (outside_valley_fee_npr >= 0),
  free_delivery_threshold_npr int CHECK (free_delivery_threshold_npr > 0),
  esewa_mode                  text NOT NULL DEFAULT 'manual_qr'
                                CHECK (esewa_mode IN ('manual_qr','epay_v2')),
  cod_max_pending_per_phone   int NOT NULL DEFAULT 2 CHECK (cod_max_pending_per_phone BETWEEN 0 AND 10),
  updated_at                  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE store_settings_audit (
  id                bigserial PRIMARY KEY,
  field_name        text NOT NULL,
  old_value         text,
  new_value         text,
  changed_by_user_id uuid REFERENCES users(id),
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- ============ CATALOG ============

CREATE TABLE products (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                 text NOT NULL UNIQUE,
  title                text NOT NULL,
  description          text NOT NULL DEFAULT '',
  material             text NOT NULL DEFAULT '',
  category             text NOT NULL DEFAULT 'bedsheet',
  compare_at_price_npr int CHECK (compare_at_price_npr > 0),
  is_published         boolean NOT NULL DEFAULT false,
  is_featured          boolean NOT NULL DEFAULT false,
  sort_order           int NOT NULL DEFAULT 0,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE product_images (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  storage_key text NOT NULL,             -- key under public bucket/prefix
  color       text,                      -- NULL = default images; else swatch key
  width       int NOT NULL,
  height      int NOT NULL,
  alt         text NOT NULL DEFAULT '',
  sort_order  int NOT NULL DEFAULT 0
);
CREATE INDEX idx_product_images ON product_images(product_id, sort_order);

CREATE TABLE product_variants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size        text NOT NULL CHECK (size IN ('Single','Double','Queen','King')),
  color       text NOT NULL,
  material    text,                      -- optional override
  price_npr   int NOT NULL CHECK (price_npr > 0),
  stock_qty   int NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  is_available boolean NOT NULL DEFAULT true,
  UNIQUE NULLS NOT DISTINCT (product_id, size, color, material)
);
CREATE INDEX idx_variants_product ON product_variants(product_id);

-- ============ CUSTOMER ADDRESSES ============

CREATE TABLE customer_addresses (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  province_id         int NOT NULL REFERENCES provinces(id),
  district_id         int NOT NULL REFERENCES districts(id),
  municipality_id     int NOT NULL REFERENCES municipalities(id),
  ward                int NOT NULL CHECK (ward > 0),
  area_tole           text NOT NULL,
  landmark            text NOT NULL DEFAULT '',
  receiver_phone_e164 text NOT NULL,
  label               text NOT NULL DEFAULT '',
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_addresses_user ON customer_addresses(user_id);

-- ============ ORDERS ============

CREATE TABLE orders (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code              text NOT NULL UNIQUE,      -- human code PCH-XXXXXX
  user_id                 uuid NOT NULL REFERENCES users(id),

  -- Immutable shipping snapshot
  ship_province           text NOT NULL,
  ship_district           text NOT NULL,
  ship_municipality       text NOT NULL,
  ship_ward               int  NOT NULL,
  ship_area_tole          text NOT NULL,
  ship_landmark           text NOT NULL DEFAULT '',
  receiver_phone_e164     text NOT NULL,

  -- Immutable money snapshot (integers, NPR)
  items_subtotal_npr     int NOT NULL CHECK (items_subtotal_npr > 0),
  delivery_charge_npr    int NOT NULL CHECK (delivery_charge_npr >= 0),
  total_amount_npr       int NOT NULL CHECK (total_amount_npr > 0),

  payment_method         text NOT NULL CHECK (payment_method IN ('esewa','cod')),
  payment_status         text NOT NULL
                           CHECK (payment_status IN
                             ('unpaid','pending_verification','paid','failed','refund_needed','expired')),
  order_status           text NOT NULL DEFAULT 'pending_approval'
                           CHECK (order_status IN
                             ('pending_approval','approved','packed','shipped','delivered',
                              'completed','returned','rejected','cancelled_by_customer','expired_unpaid')),

  -- eSewa manual QR fields
  esewa_ref_code         text,
  esewa_receipt_key      text,                       -- private storage key
  esewa_ref_submitted_at timestamptz,                -- 24h expiry clock starts here
  received_amount_npr    int,
  payment_verified_by    uuid REFERENCES users(id),
  payment_verified_at    timestamptz,

  -- Fulfilment
  courier_name           text,
  tracking_ref           text,
  rider_phone            text,
  status_note            text,

  -- Concurrency guards
  stock_decremented      boolean NOT NULL DEFAULT false,
  restocked              boolean NOT NULL DEFAULT false,

  approved_at            timestamptz,
  packed_at              timestamptz,
  shipped_at             timestamptz,
  delivered_at           timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

-- Duplicate eSewa ref codes blocked across ALL orders (NULLs excluded automatically)
CREATE UNIQUE INDEX idx_orders_esewa_ref ON orders(esewa_ref_code) WHERE esewa_ref_code IS NOT NULL;
CREATE INDEX idx_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX idx_orders_status ON orders(order_status, approved_at);
CREATE INDEX idx_orders_phone ON orders(receiver_phone_e164);
-- COD pending limit per phone:
CREATE INDEX idx_orders_cod_pending ON orders(receiver_phone_e164)
  WHERE payment_method = 'cod' AND order_status = 'pending_approval';

CREATE TABLE order_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id      uuid NOT NULL REFERENCES products(id),
  variant_id      uuid NOT NULL REFERENCES product_variants(id),
  product_title   text NOT NULL,     -- snapshot
  variant_label   text NOT NULL,     -- snapshot "Double / Sky Blue"
  unit_price_npr  int NOT NULL CHECK (unit_price_npr > 0),
  qty             int NOT NULL CHECK (qty > 0)
);
CREATE INDEX idx_order_items_order ON order_items(order_id);

CREATE TABLE order_audit_logs (
  id            bigserial PRIMARY KEY,
  order_id      uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id),   -- NULL = system job
  actor_role    text NOT NULL,               -- 'customer'|'staff'|'admin'|'system'
  from_status   text,
  to_status     text,
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_order_audit ON order_audit_logs(order_id, created_at);

-- ============ ROLE AUDIT (console-only CLI) ============

CREATE TABLE role_audit_log (
  id               bigserial PRIMARY KEY,
  target_phone_e164 text NOT NULL,
  action           text NOT NULL CHECK (action IN ('promote','demote')),
  new_role         text NOT NULL,
  operator         text NOT NULL,            -- who ran the CLI
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- ============ NOTIFICATIONS (outbox) ============

CREATE TABLE notification_jobs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  kind            text NOT NULL,
  payload         jsonb NOT NULL,            -- minimal, non-PII
  status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','sent','failed','dead')),
  attempts        int NOT NULL DEFAULT 0,
  next_retry_at   timestamptz,
  sent_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ============ BLOCKLIST ============

CREATE TABLE phone_blocklist (
  phone_e164 text PRIMARY KEY,
  reason     text NOT NULL DEFAULT '',
  added_by   text NOT NULL DEFAULT 'console',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ ESEWA EPAY (feature-flagged, Option B) ============

CREATE TABLE esewa_epay_transactions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         uuid NOT NULL UNIQUE REFERENCES orders(id),
  transaction_uuid text NOT NULL UNIQUE,
  signature        text NOT NULL,
  status           text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','complete','failed','ambiguous')),
  gateway_ref      text,
  verified_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
