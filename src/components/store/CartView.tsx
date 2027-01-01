'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/** Client cart (localStorage) — re-validated server-side at checkout. */
export default function CartView() {
  const router = useRouter();
  const [items, setItems] = useState<any[] | null>(null);
  const [details, setDetails] = useState<Record<string, any>>({});

  useEffect(() => {
    const load = () => {
      const cart = JSON.parse(localStorage.getItem('pch_cart') || '[]');
      setItems(cart);
      if (cart.length) {
        fetch('/api/catalog/products-by-ids', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ variantIds: cart.map((i: any) => i.variantId) }),
        })
          .then((r) => r.json())
          .then((d) => setDetails(d.variants || {}))
          .catch(() => {});
      }
    };
    load();
    window.addEventListener('pch-cart-changed', load);
    return () => window.removeEventListener('pch-cart-changed', load);
  }, []);

  if (items === null) return <div className="skeleton" style={{ height: 200, marginTop: 16 }} />;

  if (!items.length) {
    return (
      <div style={{ textAlign: 'center', padding: '48px 0' }}>
        <p style={{ fontSize: 40, margin: 0 }}>🛏️</p>
        <p>Your cart is empty.</p>
        <Link href="/products" className="btn btn-primary">Browse bedsheets</Link>
      </div>
    );
  }

  const setQty = (variantId: string, qty: number) => {
    const cart = items
      .map((i) => (i.variantId === variantId ? { ...i, qty } : i))
      .filter((i) => i.qty > 0);
    localStorage.setItem('pch_cart', JSON.stringify(cart));
    setItems(cart);
    window.dispatchEvent(new Event('pch-cart-changed'));
  };

  const subtotal = items.reduce((s, i) => {
    const d = details[i.variantId];
    return s + (d ? d.price * i.qty : 0);
  }, 0);

  return (
    <>
      <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
        {items.map((i) => {
          const d = details[i.variantId];
          return (
            <div key={i.variantId} className="card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                {d ? (
                  <>
                    <div style={{ fontWeight: 600 }}>{d.title}</div>
                    <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>{d.size} · {d.color}</div>
                    <div className="price">Rs. {(d.price * i.qty).toLocaleString('en-IN')}</div>
                    {!d.isAvailable || d.stockQty < i.qty ? (
                      <div style={{ color: 'var(--danger)', fontSize: 13 }}>Only {d.stockQty} available</div>
                    ) : null}
                  </>
                ) : (
                  <div className="skeleton" style={{ height: 60 }} />
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button className="btn btn-outline" style={{ minHeight: 40, padding: '4px 12px' }} onClick={() => setQty(i.variantId, i.qty - 1)}>−</button>
                <span>{i.qty}</span>
                <button className="btn btn-outline" style={{ minHeight: 40, padding: '4px 12px' }} onClick={() => setQty(i.variantId, Math.min(10, i.qty + 1))}>+</button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="sticky-bar">
        <div>
          <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Subtotal</div>
          <div className="price" style={{ fontSize: 18 }}>Rs. {subtotal.toLocaleString('en-IN')}</div>
        </div>
        <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => router.push('/checkout')}>
          Checkout →
        </button>
      </div>
    </>
  );
}
