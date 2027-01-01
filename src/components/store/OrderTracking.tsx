'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const STATUS_LABELS: Record<string, string> = {
  pending_approval: '⏳ Waiting for store approval',
  approved: '✅ Approved — being packed',
  packed: '📦 Packed',
  shipped: '🚚 Shipped',
  delivered: '🏠 Delivered',
  completed: '🎉 Completed',
  returned: '↩️ Returned',
  rejected: '❌ Rejected by store',
  cancelled_by_customer: '🚫 Cancelled by you',
  expired_unpaid: '⏰ Expired — payment not completed',
};

export default function OrderTracking({ orderId, storePhone }: { orderId: string; storePhone: string }) {
  const params = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [notFound, setNotFound] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    fetch(`/api/orders/${orderId}`).then(async (r) => {
      if (r.status === 404) { setNotFound(true); return; }
      const d = await r.json();
      if (d.ok) setData(d);
    });
  };
  useEffect(load, [orderId]);

  const cancel = async () => {
    if (!confirm('Cancel this order?')) return;
    setCancelling(true);
    const res = await fetch(`/api/orders/${orderId}/cancel`, { method: 'POST' });
    if (!res.ok) setError('Could not cancel. Please call us for help.');
    else load();
    setCancelling(false);
  };

  if (notFound) return <div className="error-box" style={{ marginTop: 16 }}>Order not found.</div>;
  if (!data) return <div className="skeleton" style={{ height: 240, marginTop: 16 }} />;

  const { order, items, timeline } = data;
  const canCancel = order.status === 'pending_approval';

  return (
    <>
      {params.get('placed') && <div className="info-box">🎉 Order placed! We'll call to confirm shortly.</div>}
      {params.get('submitted') && <div className="info-box">Payment reference submitted — we're verifying your eSewa payment.</div>}

      <div className="card" style={{ marginTop: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>{order.orderCode}</h2>
            <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
              {new Date(order.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className={`badge ${order.paymentStatus === 'paid' ? 'badge-paid' : order.paymentStatus === 'pending_verification' ? 'badge-pending' : order.paymentStatus === 'unpaid' ? 'badge-unpaid' : 'badge-problem'}`}>
              {order.paymentMethod === 'cod' ? 'COD' : 'eSewa'}: {order.paymentStatus.replace(/_/g, ' ')}
            </span>
            <div className="price" style={{ marginTop: 6 }}>Rs. {order.totalNpr.toLocaleString('en-IN')}</div>
          </div>
        </div>

        <p style={{ fontSize: 17, fontWeight: 600, margin: '14px 0 4px' }}>{STATUS_LABELS[order.status] || order.status}</p>
        {order.statusNote && <div className="error-box">Store note: {order.statusNote}</div>}
        {order.status === 'shipped' && (order.courierName || order.trackingRef) && (
          <div className="info-box">
            Courier: {order.courierName || '—'} {order.trackingRef && <>· Tracking: <strong>{order.trackingRef}</strong></>}
          </div>
        )}

        {canCancel && (
          <button className="btn btn-danger btn-block" style={{ marginTop: 12 }} disabled={cancelling} onClick={cancel}>
            {cancelling ? 'Cancelling…' : 'Cancel this order'}
          </button>
        )}
        {!canCancel && ['approved', 'packed', 'shipped'].includes(order.status) && (
          <p style={{ fontSize: 13, color: 'var(--ink-soft)', marginTop: 10 }}>
            Need changes? Your order is being prepared — please{' '}
            {storePhone && <a href={`https://wa.me/${storePhone.replace('+', '')}`} style={{ color: 'var(--brand)', fontWeight: 600 }}>call/WhatsApp us</a>}.
          </p>
        )}
        {error && <div className="error-box">{error}</div>}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Items</h3>
        {items.map((i: any, idx: number) => (
          <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
            <span>{i.title} ({i.label}) × {i.qty}</span>
            <span>Rs. {(i.unitPrice * i.qty).toLocaleString('en-IN')}</span>
          </div>
        ))}
        <hr style={{ border: 'none', borderTop: '1px solid var(--line)', margin: '10px 0' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
          <span>Delivery</span><span>Rs. {order.deliveryCharge.toLocaleString('en-IN')}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
          <span>Total</span><span>Rs. {order.totalNpr.toLocaleString('en-IN')}</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--ink-soft)', margin: '10px 0 0' }}>
          📍 {order.municipality}-{String(order.ward)}, {order.district}, {order.province} · {order.areaTole}
        </p>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>History</h3>
        {timeline.map((t: any, idx: number) => (
          <div key={idx} style={{ fontSize: 13, padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
            <strong>{STATUS_LABELS[t.toStatus] || t.toStatus}</strong>
            {t.note && <span style={{ color: 'var(--ink-soft)' }}> — {t.note}</span>}
            <div style={{ color: 'var(--ink-soft)' }}>{new Date(t.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</div>
          </div>
        ))}
      </div>
    </>
  );
}
