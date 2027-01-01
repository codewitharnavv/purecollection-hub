'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { publicAssetUrl } from '@/lib/assetUrl';

const SIZE_GUIDE = [
  { size: 'Single', inches: '60" × 90"', cm: '152 × 229 cm' },
  { size: 'Double', inches: '78" × 90"', cm: '198 × 229 cm' },
  { size: 'Queen', inches: '90" × 100"', cm: '229 × 254 cm' },
  { size: 'King', inches: '100" × 108"', cm: '254 × 274 cm' },
];

interface Props {
  product: any;
  variants: { id: string; size: string; color: string; price: number; stockQty: number }[];
  images: { storageKey: string; color: string | null; width: number; height: number }[];
  storePhone: string;
}

export default function ProductDetail({ product, variants, images, storePhone }: Props) {
  const router = useRouter();
  const colors = useMemo(() => [...new Set(variants.map((v) => v.color))], [variants]);
  const [color, setColor] = useState(colors[0] || '');
  const [size, setSize] = useState('');
  const [adding, setAdding] = useState(false);

  const colorVariants = variants.filter((v) => v.color === color);
  const sizes = [...new Set(colorVariants.map((v) => v.size))];
  const selected = size ? colorVariants.find((v) => v.size === size) : null;

  const shownImages = images.filter((im) => !im.color || im.color === color);
  const gallery = shownImages.length ? shownImages : images;

  const stockBadge = selected
    ? selected.stockQty === 0 ? { text: 'Out of stock', cls: 'badge-problem' }
      : selected.stockQty <= 3 ? { text: `Only ${selected.stockQty} left!`, cls: 'badge-pending' }
      : { text: 'In stock', cls: 'badge-paid' }
    : null;

  const addToCart = async () => {
    if (!selected) return;
    setAdding(true);
    try {
      const cart = JSON.parse(localStorage.getItem('pch_cart') || '[]');
      const existing = cart.find((i: any) => i.variantId === selected.id);
      if (existing) existing.qty = Math.min(10, existing.qty + 1);
      else cart.push({ variantId: selected.id, qty: 1 });
      localStorage.setItem('pch_cart', JSON.stringify(cart));
      window.dispatchEvent(new Event('pch-cart-changed'));
      router.push('/cart');
    } finally {
      setAdding(false);
    }
  };

  return (
    <>
      <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        {/* Gallery */}
        <div>
          <div style={{ borderRadius: 16, overflow: 'hidden', background: 'var(--brand-light)' }}>
            {gallery[0] ? (
              <img
                src={publicAssetUrl(gallery[0].storageKey)}
                alt={product.title}
                width={gallery[0].width || 800}
                height={gallery[0].height || 800}
                fetchPriority="high"
                style={{ width: '100%', aspectRatio: '1/1', objectFit: 'cover' }}
              />
            ) : (
              <div style={{ aspectRatio: '1/1', display: 'grid', placeItems: 'center', fontSize: 64 }}>🛏️</div>
            )}
          </div>
          {gallery.length > 1 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8, overflowX: 'auto' }}>
              {gallery.slice(1, 5).map((im, i) => (
                <img
                  key={i}
                  src={publicAssetUrl(im.storageKey)}
                  alt=""
                  width={80}
                  height={80}
                  loading="lazy"
                  style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 10 }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Details */}
        <div>
          <h1 style={{ fontSize: 22, margin: 0 }}>{product.title}</h1>
          {product.compareAtPrice && selected && (
            <div style={{ margin: '8px 0' }}>
              <span className="price" style={{ fontSize: 22 }}>Rs. {selected.price.toLocaleString('en-IN')}</span>
              <span className="price-compare">Rs. {product.compareAtPrice.toLocaleString('en-IN')}</span>
            </div>
          )}

          {/* Color swatches — swap images per product_images.color */}
          {colors.length > 0 && (
            <div>
              <span className="label">Color</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {colors.map((c) => (
                  <button
                    key={c}
                    onClick={() => { setColor(c); setSize(''); }}
                    className="btn"
                    style={{
                      padding: '8px 14px', minHeight: 40, fontSize: 14,
                      background: c === color ? 'var(--brand)' : '#fff',
                      color: c === color ? '#fff' : 'var(--ink)',
                      border: `1.5px solid ${c === color ? 'var(--brand)' : 'var(--line)'}`,
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sizes */}
          {sizes.length > 0 && (
            <div>
              <span className="label">Size</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {sizes.map((s) => {
                  const v = colorVariants.find((x) => x.size === s);
                  const disabled = !v || v.stockQty === 0;
                  return (
                    <button
                      key={s}
                      disabled={disabled}
                      onClick={() => setSize(s)}
                      className="btn"
                      style={{
                        padding: '8px 14px', minHeight: 40, fontSize: 14,
                        background: s === size ? 'var(--brand)' : '#fff',
                        color: disabled ? '#bbb' : s === size ? '#fff' : 'var(--ink)',
                        border: `1.5px solid ${s === size ? 'var(--brand)' : 'var(--line)'}`,
                      }}
                    >
                      {s}{v ? ` · Rs. ${v.price.toLocaleString('en-IN')}` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {stockBadge && <p style={{ margin: '12px 0 4px' }}><span className={`badge ${stockBadge.cls}`}>{stockBadge.text}</span></p>}

          <p style={{ color: 'var(--ink-soft)', fontSize: 15 }}>{product.description}</p>

          <details style={{ margin: '12px 0' }}>
            <summary style={{ fontWeight: 600, cursor: 'pointer' }}>Size guide</summary>
            <table style={{ width: '100%', fontSize: 14, marginTop: 8, borderCollapse: 'collapse' }}>
              <thead><tr><th style={{ textAlign: 'left', padding: 4 }}>Size</th><th style={{ textAlign: 'left', padding: 4 }}>Inches</th><th style={{ textAlign: 'left', padding: 4 }}>Centimeters</th></tr></thead>
              <tbody>
                {SIZE_GUIDE.map((g) => (
                  <tr key={g.size} style={{ borderTop: '1px solid var(--line)' }}>
                    <td style={{ padding: 4 }}>{g.size}</td><td style={{ padding: 4 }}>{g.inches}</td><td style={{ padding: 4 }}>{g.cm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            {storePhone && (
              <>
                <a href={`tel:${storePhone}`} className="btn btn-outline" style={{ flex: 1 }}>📞 Call store</a>
                <a
                  href={`https://wa.me/${storePhone.replace('+', '')}?text=${encodeURIComponent(`Hi! I'm interested in ${product.title}`)}`}
                  target="_blank" rel="noopener"
                  className="btn btn-outline" style={{ flex: 1 }}
                >
                  WhatsApp
                </a>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Sticky add-to-cart (mobile) */}
      <div className="sticky-bar">
        <div style={{ flex: 1 }}>
          {selected ? (
            <>
              <div className="price" style={{ fontSize: 18 }}>Rs. {selected.price.toLocaleString('en-IN')}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{selected.size} · {selected.color}</div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>Select a size to continue</div>
          )}
        </div>
        <button className="btn btn-primary" disabled={!selected || selected.stockQty === 0 || adding} onClick={addToCart}>
          {selected && selected.stockQty === 0 ? 'Out of stock' : 'Add to Cart'}
        </button>
      </div>
    </>
  );
}
