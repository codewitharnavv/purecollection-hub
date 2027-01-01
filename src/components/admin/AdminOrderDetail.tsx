'use client';

import { useEffect, useState } from 'react';

export default function AdminOrderDetail({ orderId }: { orderId: string }) {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    fetch(`/api/admin/orders/${orderId}`).then((r) => r.json()).then((d) => d.ok && setData(d));
  }, [orderId]);

  if (!data) return <div className="skeleton" style={{ height: 240 }} />;
  const { order, items, audit, receiptUrl } = data;

  return (
    <>
      <div className="card">
        <h2 style={{ margin: '0 0 8px' }}>{order.order_code}</h2>
        <div style={{ fontSize: 14 }}>
          <div>Customer: {order.customerPhone}</div>
          <div>Receiver: {order.receiver_phone_e164}</div>
          <div>📍 {order.ship_municipality}-{order.ship_ward}, {order.ship_district}, {order.ship_province} · {order.ship_area_tole}{order.ship_landmark ? ` (near ${order.ship_landmark})` : ''}</div>
          <div>Payment: {order.payment_method} / <strong>{order.payment_status}</strong> {order.esewa_ref_code && <>· Ref: <code>{order.esewa_ref_code}</code></>}</div>
          <div>Total: <strong>Rs. {order.total_amount_npr.toLocaleString('en-IN')}</strong> (items {order.items_subtotal_npr} + delivery {order.delivery_charge_npr})</div>
        </div>
        {receiptUrl && (
          <p style={{ marginTop: 10 }}>
            <a href={receiptUrl} target="_blank" rel="noopener" className="btn btn-outline" style={{ minHeight: 40, fontSize: 13 }}>
              🧾 View payment receipt (private, expires in 5 min)
            </a>
          </p>
        )}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Items</h3>
        {items.map((i: any, idx: number) => (
          <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
            <span>{i.qty} × {i.title} ({i.label})</span>
            <span>Rs. {(i.unitPrice * i.qty).toLocaleString('en-IN')}</span>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Audit trail</h3>
        {audit.map((a: any, idx: number) => (
          <div key={idx} style={{ fontSize: 13, padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
            <strong>{a.fromStatus || '∅'} → {a.toStatus || a.note || '—'}</strong>
            <span style={{ color: 'var(--ink-soft)' }}> by {a.actorRole} · {new Date(a.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span>
            {a.note && <div style={{ color: 'var(--ink-soft)' }}>{a.note}</div>}
          </div>
        ))}
      </div>
    </>
  );
}
