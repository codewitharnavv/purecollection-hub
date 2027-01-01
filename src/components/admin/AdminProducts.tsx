'use client';

import { useEffect, useState } from 'react';

export default function AdminProducts() {
  const [products, setProducts] = useState<any[]>([]);

  const load = () => fetch('/api/admin/products').then((r) => r.json()).then((d) => setProducts(d.products || []));
  useEffect(() => { load(); }, []);

  const togglePublish = async (p: any) => {
    const res = await fetch('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: p.id, slug: p.slug, title: p.title, description: p.description,
        material: p.material, category: p.category,
        compareAtPriceNpr: p.compare_at_price_npr,
        isPublished: !p.is_published, isFeatured: p.is_featured, sortOrder: p.sort_order,
        variants: (p.variants || []).map((v: any) => ({
          id: v.id, size: v.size, color: v.color, material: v.material,
          priceNpr: v.priceNpr, stockQty: v.stockQty, isAvailable: v.isAvailable,
        })),
      }),
    });
    const d = await res.json();
    if (!res.ok) alert(d.error || 'Failed');
    load();
  };

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {products.map((p) => (
        <div key={p.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <strong>{p.title}</strong>
            <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
              /{p.slug} · {p.material} · {(p.variants || []).length} variants · total stock {(p.variants || []).reduce((s: number, v: any) => s + v.stockQty, 0)}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className={`badge ${p.is_published ? 'badge-paid' : 'badge-unpaid'}`}>{p.is_published ? 'Published' : 'Draft'}</span>
            <button className="btn btn-outline" style={{ minHeight: 40, fontSize: 13 }} onClick={() => togglePublish(p)}>
              {p.is_published ? 'Unpublish' : 'Publish'}
            </button>
          </div>
        </div>
      ))}
      {!products.length && <p style={{ color: 'var(--ink-soft)' }}>No products yet.</p>}
    </div>
  );
}
