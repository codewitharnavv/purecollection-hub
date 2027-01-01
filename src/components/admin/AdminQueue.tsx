'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

const TABS = [
  { id: 'pending_approval', label: 'Pending Approval' },
  { id: 'approved', label: 'Approved / Packing' },
  { id: 'in_transit', label: 'In Transit' },
  { id: 'done', label: 'Delivered' },
  { id: 'problems', label: 'Problems' },
];

export default function AdminQueue() {
  const [tab, setTab] = useState('pending_approval');
  const [orders, setOrders] = useState<any[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setOrders(null);
    fetch(`/api/admin/orders?tab=${tab}`).then(async (r) => {
      if (r.status === 403 || r.status === 401) { window.location.href = '/login?next=/admin'; return; }
      const d = await r.json();
      setOrders(d.orders || []);
    });
  }, [tab]);
  useEffect(load, [load]);

  const act = async (orderId: string, action: string, extra: Record<string, unknown> = {}) => {
    setBusyId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      });
      const d = await res.json();
      if (!res.ok) alert(d.error || 'Action failed');
      load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 14 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className="btn"
            style={{
              minHeight: 40, padding: '6px 14px', fontSize: 13, whiteSpace: 'nowrap',
              background: tab === t.id ? 'var(--brand)' : '#fff',
              color: tab === t.id ? '#fff' : 'var(--ink)',
              border: '1.5px solid var(--line)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {orders === null ? (
        <div className="skeleton" style={{ height: 200 }} />
      ) : !orders.length ? (
        <p style={{ color: 'var(--ink-soft)' }}>Nothing here right now.</p>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {orders.map((o) => (
            <div key={o.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <div>
                  <Link href={`/admin/orders/${o.id}`} style={{ fontWeight: 700, color: 'var(--brand)' }}>{o.orderCode}</Link>
                  <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
                    {o.municipality}-{o.ward} · {o.areaTole} · {new Date(o.createdAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                  </div>
                  {o.items?.map((i: any, idx: number) => (
                    <div key={idx} style={{ fontSize: 13 }}>{i.qty} × {i.title} ({i.label})</div>
                  ))}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="price">Rs. {o.totalNpr?.toLocaleString('en-IN')}</div>
                  <span className={`badge ${o.paymentStatus === 'paid' ? 'badge-paid' : o.paymentStatus === 'unpaid' ? 'badge-unpaid' : o.paymentStatus === 'pending_verification' ? 'badge-pending' : 'badge-problem'}`}>
                    {o.paymentMethod === 'cod'
                      ? `COD: Collect NPR ${o.totalNpr?.toLocaleString('en-IN')}`
                      : o.paymentStatus === 'paid' ? 'eSewa: PAID' : `eSewa: ${o.paymentStatus.replace(/_/g, ' ')}`}
                  </span>
                  {o.riskCount > 0 && (
                    <div style={{ fontSize: 12, color: 'var(--warn)', marginTop: 4 }}>⚠️ {o.riskCount} prior rejected/returned</div>
                  )}
                  {o.isBlocked && <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 2 }}>🚫 BLOCKED PHONE</div>}
                </div>
              </div>

              {/* Row actions per tab */}
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                {tab === 'pending_approval' && (
                  <>
                    <button className="btn btn-primary" style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }} disabled={busyId === o.id} onClick={() => act(o.id, 'approve')}>✓ Approve</button>
                    <RejectButton onReject={(note) => act(o.id, 'reject', { statusNote: note })} disabled={busyId === o.id} />
                  </>
                )}
                {tab === 'approved' && o.status === 'approved' && (
                  <button className="btn btn-primary" style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }} disabled={busyId === o.id} onClick={() => act(o.id, 'mark_packed')}>📦 Mark Packed</button>
                )}
                {tab === 'approved' && o.status === 'packed' && (
                  <ShipButton onShip={(extra) => act(o.id, 'mark_shipped', extra)} disabled={busyId === o.id} />
                )}
                {tab === 'in_transit' && (
                  <>
                    <button className="btn btn-primary" style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }} disabled={busyId === o.id} onClick={() => act(o.id, 'mark_delivered')}>🏠 Mark Delivered</button>
                    <ReturnButton onReturn={(restock) => act(o.id, 'mark_returned', { restock })} disabled={busyId === o.id} />
                  </>
                )}
                {tab === 'done' && o.status === 'delivered' && (
                  <button className="btn btn-outline" style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }} disabled={busyId === o.id} onClick={() => act(o.id, 'mark_completed')}>Complete</button>
                )}
                {o.paymentMethod === 'esewa' && o.paymentStatus === 'pending_verification' && (
                  <ConfirmPaymentButton
                    expected={o.totalNpr}
                    onConfirm={(amount) => act(o.id, 'confirm_payment', { receivedAmountNpr: amount })}
                    disabled={busyId === o.id}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function RejectButton({ onReject, disabled }: { onReject: (note?: string) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  if (!open) return <button className="btn btn-danger" style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }} disabled={disabled} onClick={() => setOpen(true)}>✗ Reject</button>;
  return (
    <div style={{ display: 'flex', gap: 6, width: '100%' }}>
      <input className="input" style={{ flex: 1 }} placeholder="Reason (optional)" value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
      <button className="btn btn-danger" style={{ minHeight: 40, fontSize: 13 }} onClick={() => { onReject(note || undefined); setOpen(false); }}>Confirm reject</button>
      <button className="btn btn-outline" style={{ minHeight: 40, fontSize: 13 }} onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}

function ShipButton({ onShip, disabled }: { onShip: (extra: any) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ courierName: '', trackingRef: '', riderPhone: '' });
  if (!open) return <button className="btn btn-primary" style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }} disabled={disabled} onClick={() => setOpen(true)}>🚚 Mark Shipped</button>;
  return (
    <div style={{ width: '100%' }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: 1, minWidth: 120 }} placeholder="Courier / rider name" value={f.courierName} onChange={(e) => setF({ ...f, courierName: e.target.value })} />
        <input className="input" style={{ flex: 1, minWidth: 120 }} placeholder="Tracking ref" value={f.trackingRef} onChange={(e) => setF({ ...f, trackingRef: e.target.value })} />
        <input className="input" style={{ flex: 1, minWidth: 120 }} placeholder="Rider phone" value={f.riderPhone} onChange={(e) => setF({ ...f, riderPhone: e.target.value })} />
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <button className="btn btn-primary" style={{ minHeight: 40, fontSize: 13 }} onClick={() => { onShip(f); setOpen(false); }}>Confirm shipped</button>
        <button className="btn btn-outline" style={{ minHeight: 40, fontSize: 13 }} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

function ReturnButton({ onReturn, disabled }: { onReturn: (restock: boolean) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn btn-danger" style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }} disabled={disabled} onClick={() => setOpen(true)}>↩ Mark Returned</button>;
  return (
    <div style={{ width: '100%' }}>
      <div className="info-box" style={{ marginTop: 0 }}>Was the returned item inspected and resellable?</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn btn-outline" style={{ minHeight: 40, fontSize: 13 }} disabled={disabled} onClick={() => { onReturn(true); setOpen(false); }}>✓ Yes — restock</button>
        <button className="btn btn-danger" style={{ minHeight: 40, fontSize: 13 }} disabled={disabled} onClick={() => { onReturn(false); setOpen(false); }}>✗ No — damaged, do NOT restock</button>
        <button className="btn btn-outline" style={{ minHeight: 40, fontSize: 13 }} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

function ConfirmPaymentButton({ expected, onConfirm, disabled }: { expected: number; onConfirm: (amount: number) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState('');
  if (!open) return <button className="btn btn-outline" style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }} disabled={disabled} onClick={() => setOpen(true)}>💰 Confirm eSewa Payment</button>;
  return (
    <div style={{ width: '100%' }}>
      <div style={{ fontSize: 13, marginBottom: 4 }}>Order total: <strong>Rs. {expected.toLocaleString('en-IN')}</strong> — enter the exact amount received:</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input className="input" type="number" style={{ width: 160 }} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Received NPR" autoFocus />
        <button
          className="btn btn-primary" style={{ minHeight: 40, fontSize: 13 }}
          onClick={() => {
            const n = Number(amount);
            if (!Number.isInteger(n) || n <= 0) { setErr('Enter a whole NPR amount.'); return; }
            setErr('');
            onConfirm(n); setOpen(false);
          }}
        >Verify</button>
        <button className="btn btn-outline" style={{ minHeight: 40, fontSize: 13 }} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {err && <div className="error-box">{err}</div>}
    </div>
  );
}
