'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const STATUS_LABELS: Record<string, string> = {
  pending_approval: 'Waiting for store approval',
  approved: 'Approved — being packed',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  completed: 'Completed',
  returned: 'Returned',
  rejected: 'Rejected by store',
  cancelled_by_customer: 'Cancelled by you',
  expired_unpaid: 'Expired (payment not completed)',
};

const BADGES: Record<string, string> = {
  paid: 'badge-paid', pending_verification: 'badge-pending', unpaid: 'badge-unpaid',
  refund_needed: 'badge-problem', failed: 'badge-problem', expired: 'badge-problem',
};

export default function OrdersList() {
  const [orders, setOrders] = useState<any[] | null>(null);

  useEffect(() => {
    fetch('/api/orders').then((r) => r.json()).then((d) => setOrders(d.orders || [])).catch(() => setOrders([]));
  }, []);

  if (orders === null) return <div className="skeleton" style={{ height: 200, marginTop: 16 }} />;
  if (!orders.length) return <p style={{ color: 'var(--ink-soft)', marginTop: 16 }}>No orders yet — your first bedsheet awaits!</p>;

  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      {orders.map((o) => (
        <Link key={o.id} href={`/orders/${o.id}`} className="card" style={{ display: 'block' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{o.orderCode}</strong>
            <span className={`badge ${BADGES[o.paymentStatus] || 'badge-unpaid'}`}>{o.paymentStatus.replace(/_/g, ' ')}</span>
          </div>
          <div style={{ fontSize: 14, color: 'var(--ink-soft)', marginTop: 4 }}>
            {STATUS_LABELS[o.status] || o.status} · Rs. {o.totalNpr?.toLocaleString('en-IN')} · {o.paymentMethod === 'cod' ? 'COD' : 'eSewa'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
            {o.items?.map((i: any) => `${i.title} × ${i.qty}`).join(', ')}
          </div>
        </Link>
      ))}
    </div>
  );
}
