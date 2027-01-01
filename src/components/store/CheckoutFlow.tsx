'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Props { storePhone: string }

/**
 * Checkout: address cascade (Province→District→Municipality+Ward), server-computed
 * delivery fee, payment choice, eSewa manual QR instructions + ref code submit.
 */
export default function CheckoutFlow({ storePhone }: Props) {
  const router = useRouter();
  const [cart, setCart] = useState<any[]>([]);
  const [provinces, setProvinces] = useState<any[]>([]);
  const [districts, setDistricts] = useState<any[]>([]);
  const [municipalities, setMunicipalities] = useState<any[]>([]);
  const [form, setForm] = useState({ provinceId: '', districtId: '', municipalityId: '', ward: '', areaTole: '', landmark: '', receiverPhone: '' });
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'esewa'>('cod');
  const [quote, setQuote] = useState<any>(null);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState('');
  const [placedOrder, setPlacedOrder] = useState<any>(null);
  const [esewaRef, setEsewaRef] = useState('');
  const [esewaInfo, setEsewaInfo] = useState<any>(null);
  const [refError, setRefError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCart(JSON.parse(localStorage.getItem('pch_cart') || '[]'));
    fetch('/api/geo').then((r) => r.json()).then((d) => setProvinces(d.provinces || []));
    fetch('/api/store-info').then((r) => r.json()).then((d) => setEsewaInfo(d)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!form.provinceId) { setDistricts([]); return; }
    fetch(`/api/geo?provinceId=${form.provinceId}`).then((r) => r.json()).then((d) => setDistricts(d.districts || []));
  }, [form.provinceId]);

  useEffect(() => {
    if (!form.districtId) { setMunicipalities([]); return; }
    fetch(`/api/geo?districtId=${form.districtId}`).then((r) => r.json()).then((d) => setMunicipalities(d.municipalities || []));
  }, [form.districtId]);

  // Live delivery quote whenever address + cart are ready
  useEffect(() => {
    if (!form.municipalityId || !form.ward || !cart.length) { setQuote(null); return; }
    fetch('/api/checkout/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: cart.map((i) => ({ variantId: i.variantId, qty: i.qty })),
        municipalityId: Number(form.municipalityId),
        ward: Number(form.ward),
      }),
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) { setQuote(null); setError(d.error || ''); } else { setQuote(d); setError(''); }
      })
      .catch(() => {});
  }, [form.municipalityId, form.ward, cart]);

  const place = async () => {
    setError('');
    setPlacing(true);
    try {
      const res = await fetch('/api/checkout/place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((i) => ({ variantId: i.variantId, qty: i.qty })),
          municipalityId: Number(form.municipalityId),
          ward: Number(form.ward),
          areaTole: form.areaTole,
          landmark: form.landmark,
          receiverPhone: form.receiverPhone,
          paymentMethod,
        }),
      });
      const d = await res.json();
      if (!res.ok) { setError(d.error || 'Could not place the order.'); return; }
      localStorage.removeItem('pch_cart');
      window.dispatchEvent(new Event('pch-cart-changed'));
      if (paymentMethod === 'esewa') {
        setPlacedOrder(d); // stay on page to show QR + collect ref code
        fetch('/api/store-info').then((r) => r.json()).then(setEsewaInfo).catch(() => {});
      } else {
        router.push(`/orders/${d.orderId}?placed=1`);
      }
    } finally {
      setPlacing(false);
    }
  };

  const submitRef = async () => {
    setRefError('');
    const res = await fetch('/api/payments/esewa/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: placedOrder.orderId, refCode: esewaRef }),
    });
    const d = await res.json();
    if (!res.ok) { setRefError(d.error || 'Could not save the reference.'); return; }
    router.push(`/orders/${placedOrder.orderId}?submitted=1`);
  };

  // ------- Post-placement eSewa QR screen -------
  if (placedOrder) {
    return (
      <div className="card" style={{ marginTop: 12, padding: 20 }}>
        <h2 style={{ margin: '0 0 4px', color: 'var(--success)' }}>Order placed! 🎉</h2>
        <p style={{ margin: '0 0 16px', fontSize: 14 }}>
          Order <strong>{placedOrder.orderCode}</strong> · Total <strong>Rs. {placedOrder.total?.toLocaleString('en-IN')}</strong>
        </p>
        <div className="info-box">
          <strong>Step 1:</strong> Send <strong>Rs. {placedOrder.total?.toLocaleString('en-IN')}</strong> via eSewa to:
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '10px 0' }}>
          <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: 1 }}>{esewaInfo?.esewaNumber || '(not set)'}</span>
          {esewaInfo?.esewaNumber && (
            <button
              className="btn btn-outline" style={{ minHeight: 40, padding: '6px 14px' }}
              onClick={async () => { await navigator.clipboard.writeText(esewaInfo.esewaNumber); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
            >
              {copied ? '✓ Copied' : 'Copy'}
            </button>
          )}
        </div>
        {esewaInfo?.esewaQrUrl && (
          <div style={{ textAlign: 'center', margin: '10px 0' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={esewaInfo.esewaQrUrl} alt="eSewa QR code" width={220} height={220} style={{ borderRadius: 12 }} />
          </div>
        )}
        <div className="info-box">
          <strong>Step 2:</strong> Paste the eSewa transaction reference code below. We'll verify the payment and confirm your order.
        </div>
        <input
          className="input" placeholder="e.g. 9A2B3C4D" value={esewaRef}
          onChange={(e) => setEsewaRef(e.target.value.trim())}
          style={{ marginTop: 8 }}
        />
        {refError && <div className="error-box">{refError}</div>}
        <button className="btn btn-primary btn-block" style={{ marginTop: 10 }} disabled={esewaRef.length < 4} onClick={submitRef}>
          Submit reference code
        </button>
        <button className="btn btn-outline btn-block" style={{ marginTop: 8 }} onClick={() => router.push(`/orders/${placedOrder.orderId}`)}>
          I'll pay later — go to my order
        </button>
      </div>
    );
  }

  const canPlace =
    cart.length > 0 && form.municipalityId && form.ward && form.areaTole.length >= 3 &&
    form.receiverPhone.replace(/\D/g, '').length >= 9 && (paymentMethod === 'esewa' || !!quote);

  return (
    <>
      {cart.length === 0 && (
        <div className="error-box">Your cart is empty. Add bedsheets first!</div>
      )}

      <div className="card" style={{ marginTop: 12 }}>
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Delivery address</h2>
        <label className="label">Province</label>
        <select className="select" value={form.provinceId} onChange={(e) => setForm({ ...form, provinceId: e.target.value, districtId: '', municipalityId: '' })}>
          <option value="">Select province…</option>
          {provinces.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <label className="label">District</label>
        <select className="select" value={form.districtId} onChange={(e) => setForm({ ...form, districtId: e.target.value, municipalityId: '' })} disabled={!form.provinceId}>
          <option value="">Select district…</option>
          {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <label className="label">Municipality / Sub-Metropolitan City</label>
        <select className="select" value={form.municipalityId} onChange={(e) => setForm({ ...form, municipalityId: e.target.value })} disabled={!form.districtId}>
          <option value="">Select municipality…</option>
          {municipalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <label className="label">Ward no.</label>
        <input className="input" type="number" min={1} max={35} value={form.ward} onChange={(e) => setForm({ ...form, ward: e.target.value })} />
        <label className="label">Area / Tole</label>
        <input className="input" value={form.areaTole} onChange={(e) => setForm({ ...form, areaTole: e.target.value })} placeholder="e.g. Battery Marg, Ward 5" />
        <label className="label">Nearby landmark (optional)</label>
        <input className="input" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} placeholder="e.g. near Hetauda hospital gate" />
        <label className="label">Receiver's phone (who will get the parcel)</label>
        <input className="input" type="tel" inputMode="tel" value={form.receiverPhone} onChange={(e) => setForm({ ...form, receiverPhone: e.target.value })} placeholder="98XXXXXXXX" />
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Payment</h2>
        {[
          { id: 'cod', label: 'Cash on Delivery', sub: 'Pay when the parcel arrives. Store calls to confirm first.' },
          { id: 'esewa', label: 'eSewa (QR transfer)', sub: 'Transfer now, submit the reference code, store verifies.' },
        ].map((opt) => (
          <label key={opt.id} style={{ display: 'flex', gap: 10, padding: '10px 0', cursor: 'pointer', borderBottom: '1px solid var(--line)' }}>
            <input type="radio" name="payment" checked={paymentMethod === opt.id} onChange={() => setPaymentMethod(opt.id as any)} />
            <span>
              <strong>{opt.label}</strong>
              <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>{opt.sub}</div>
            </span>
          </label>
        ))}
      </div>

      {quote && (
        <div className="card" style={{ marginTop: 12 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Order summary</h2>
          {quote.items.map((i: any, idx: number) => (
            <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
              <span>{i.title} ({i.label}) × {i.qty}</span>
              <span>Rs. {i.lineTotal.toLocaleString('en-IN')}</span>
            </div>
          ))}
          <hr style={{ border: 'none', borderTop: '1px solid var(--line)', margin: '10px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
            <span>Items subtotal</span><span>Rs. {quote.itemsSubtotal.toLocaleString('en-IN')}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
            <span>Delivery ({quote.zone === 'local_hetauda' ? 'Hetauda local' : 'Nationwide courier'})</span>
            <span>{quote.freeDelivery ? <strong style={{ color: 'var(--success)' }}>FREE</strong> : `Rs. ${quote.deliveryCharge}`}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginTop: 4 }}>
            <span>Total</span><span>Rs. {quote.total.toLocaleString('en-IN')}</span>
          </div>
        </div>
      )}

      {error && <div className="error-box" style={{ marginTop: 12 }}>{error}</div>}

      <div className="sticky-bar">
        <div>
          <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Total</div>
          <div className="price" style={{ fontSize: 18 }}>Rs. {(quote?.total ?? 0).toLocaleString('en-IN')}</div>
        </div>
        <button className="btn btn-primary" style={{ flex: 1 }} disabled={!canPlace || placing} onClick={place}>
          {placing ? 'Placing order…' : paymentMethod === 'cod' ? 'Place COD order' : 'Place order & pay via eSewa'}
        </button>
      </div>
    </>
  );
}
