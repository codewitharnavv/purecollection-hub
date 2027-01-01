'use client';

import { useEffect, useState } from 'react';

/**
 * Store settings — every save requires a TOTP step-up code.
 * Values come from the server; nothing is hardcoded in components.
 */
export default function AdminSettings() {
  const [settings, setSettings] = useState<any>(null);
  const [hasTotp, setHasTotp] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [enrollUri, setEnrollUri] = useState('');
  const [enrollSecret, setEnrollSecret] = useState('');
  const [confirmCode, setConfirmCode] = useState('');

  const load = () =>
    fetch('/api/admin/settings').then(async (r) => {
      if (r.status === 403) { window.location.href = '/login?next=/admin/settings'; return; }
      const d = await r.json();
      setSettings(d.settings); setHasTotp(d.hasTotp);
    });
  useEffect(() => { load(); }, []);

  if (!settings) return <div className="skeleton" style={{ height: 300 }} />;

  const set = (k: string, v: any) => setSettings({ ...settings, [k]: v });

  const save = async () => {
    setErr(''); setMsg('');
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        totpCode,
        esewaNumber: settings.esewa_number,
        esewaQrAssetUrl: settings.esewa_qr_asset_url,
        adminPhoneE164: settings.admin_phone_e164,
        localHetaudaFeeNpr: Number(settings.local_hetauda_fee_npr),
        outsideValleyFeeNpr: Number(settings.outside_valley_fee_npr),
        freeDeliveryThresholdNpr: settings.free_delivery_threshold_npr ? Number(settings.free_delivery_threshold_npr) : null,
        codMaxPendingPerPhone: Number(settings.cod_max_pending_per_phone),
      }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Save failed');
    else setMsg(d.noChanges ? 'Nothing changed.' : `Saved ${d.changed} field(s). Owner alerted.`);
    setTotpCode('');
    load();
  };

  const startEnroll = async () => {
    const d = await fetch('/api/admin/totp/enroll', { method: 'POST' }).then((r) => r.json());
    setEnrollSecret(d.secret); setEnrollUri(d.uri);
  };

  const confirmEnroll = async () => {
    const res = await fetch('/api/admin/totp/enroll', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmCode }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.error); return; }
    setHasTotp(true); setEnrollUri(''); setMsg('Authenticator app linked ✓');
  };

  return (
    <div style={{ maxWidth: 560 }}>
      {!hasTotp && (
        <div className="card" style={{ borderColor: 'var(--warn)', marginBottom: 16 }}>
          <strong style={{ color: 'var(--warn)' }}>⚠️ Two-factor auth not set up</strong>
          <p style={{ fontSize: 14 }}>Settings changes require a TOTP code. Link an authenticator app first.</p>
          <button className="btn btn-primary" style={{ minHeight: 40, fontSize: 13 }} onClick={startEnroll}>Set up authenticator</button>
          {enrollUri && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 13 }}>Add this secret to Google Authenticator / Authy:</div>
              <code style={{ fontSize: 16, userSelect: 'all', wordBreak: 'break-all' }}>{enrollSecret}</code>
              <div style={{ fontSize: 12, color: 'var(--ink-soft)', wordBreak: 'break-all' }}>{enrollUri}</div>
              <input className="input" style={{ marginTop: 8 }} placeholder="Enter code from app to confirm" value={confirmCode} onChange={(e) => setConfirmCode(e.target.value)} maxLength={6} />
              <button className="btn btn-primary btn-block" style={{ marginTop: 8, minHeight: 40, fontSize: 13 }} onClick={confirmEnroll}>Confirm enrollment</button>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>Payment & Contact</h2>
        <label className="label">eSewa number (receiver)</label>
        <input className="input" value={settings.esewa_number || ''} onChange={(e) => set('esewa_number', e.target.value)} placeholder="98XXXXXXXX" />
        <label className="label">eSewa QR image URL (public asset)</label>
        <input className="input" value={settings.esewa_qr_asset_url || ''} onChange={(e) => set('esewa_qr_asset_url', e.target.value)} placeholder="https://…/qr.webp" />
        <label className="label">Store support phone (E.164)</label>
        <input className="input" value={settings.admin_phone_e164} onChange={(e) => set('admin_phone_e164', e.target.value)} />

        <h2 style={{ margin: '16px 0 8px', fontSize: 17 }}>Delivery Fees (NPR)</h2>
        <label className="label">Hetauda Sub-Metropolitan (eligible wards)</label>
        <input className="input" type="number" value={settings.local_hetauda_fee_npr} onChange={(e) => set('local_hetauda_fee_npr', e.target.value)} />
        <label className="label">Outside valley / courier</label>
        <input className="input" type="number" value={settings.outside_valley_fee_npr} onChange={(e) => set('outside_valley_fee_npr', e.target.value)} />
        <label className="label">Free delivery threshold (blank = none)</label>
        <input className="input" type="number" value={settings.free_delivery_threshold_npr || ''} onChange={(e) => set('free_delivery_threshold_npr', e.target.value)} />
        <label className="label">Max simultaneous pending COD orders per phone</label>
        <input className="input" type="number" value={settings.cod_max_pending_per_phone} onChange={(e) => set('cod_max_pending_per_phone', e.target.value)} />

        <label className="label" style={{ marginTop: 16 }}>Authenticator code (required to save)</label>
        <input
          className="input" inputMode="numeric" maxLength={6} value={totpCode}
          onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
          placeholder="6-digit code" style={{ maxWidth: 200 }}
        />
        {err && <div className="error-box">{err}</div>}
        {msg && <div className="info-box">{msg}</div>}
        <button className="btn btn-primary btn-block" style={{ marginTop: 14 }} disabled={totpCode.length !== 6 || !hasTotp} onClick={save}>
          Save settings
        </button>
      </div>
    </div>
  );
}
