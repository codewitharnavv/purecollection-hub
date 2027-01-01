'use client';

import Link from 'next/link';
import { publicAssetUrl } from '@/lib/assetUrl';

export default function ProductCard({ product }: { product: any }) {
  return (
    <Link
      href={`/products/${product.slug}`}
      className="card"
      style={{ padding: 0, overflow: 'hidden', display: 'block' }}
    >
      <div style={{ aspectRatio: '1/1', background: 'var(--brand-light)', position: 'relative' }}>
        {product.image ? (
          <img
            src={publicAssetUrl(product.image)}
            alt={product.title}
            width={400}
            height={400}
            loading="lazy"
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <div style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 40 }}>🛏️</div>
        )}
      </div>
      <div style={{ padding: 12 }}>
        <div style={{ fontWeight: 600, fontSize: 14, minHeight: 40 }}>{product.title}</div>
        <div className="price" style={{ marginTop: 6 }}>
          from Rs. {Number(product.fromPrice).toLocaleString('en-IN')}
        </div>
      </div>
    </Link>
  );
}
