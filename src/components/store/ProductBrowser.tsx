'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import ProductCard from './ProductCard';

const SIZES = ['Single', 'Double', 'Queen', 'King'];
const MATERIALS = ['Cotton', 'Glace Cotton', 'Microfiber'];

export default function ProductBrowser() {
  const params = useSearchParams();
  const [products, setProducts] = useState<any[] | null>(null);
  const [q, setQ] = useState(params.get('q') || '');
  const [size, setSize] = useState(params.get('size') || '');
  const [material, setMaterial] = useState(params.get('material') || '');
  const [inStock, setInStock] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (size) sp.set('size', size);
    if (material) sp.set('material', material);
    if (inStock) sp.set('inStock', '1');
    const t = setTimeout(() => {
      fetch(`/api/catalog/products?${sp}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d) => setProducts(d.products || []))
        .catch(() => {});
    }, 250); // debounce search
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, size, material, inStock]);

  return (
    <>
      <input
        className="input"
        placeholder="Search bedsheets…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        style={{ marginBottom: 10 }}
        aria-label="Search"
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <select className="select" style={{ width: 'auto' }} value={size} onChange={(e) => setSize(e.target.value)} aria-label="Size">
          <option value="">All sizes</option>
          {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="select" style={{ width: 'auto' }} value={material} onChange={(e) => setMaterial(e.target.value)} aria-label="Material">
          <option value="">All materials</option>
          {MATERIALS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
          <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> In stock
        </label>
      </div>

      {products === null ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 14 }}>
          {[...Array(6)].map((_, i) => <div key={i} className="skeleton" style={{ height: 240 }} />)}
        </div>
      ) : products.length === 0 ? (
        <p style={{ color: 'var(--ink-soft)' }}>No bedsheets match. Try clearing the filters.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 14 }}>
          {products.map((p) => <ProductCard key={p.slug} product={p} />)}
        </div>
      )}
    </>
  );
}
