import Link from 'next/link';
import { sql } from '@/lib/db';
import ProductCard from '@/components/store/ProductCard';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const products = await sql`
    SELECT p.slug, p.title, p.material,
      MIN(v.price_npr)::int AS "fromPrice",
      COALESCE((SELECT pi.storage_key FROM product_images pi
                WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1), '') AS image
    FROM products p JOIN product_variants v ON v.product_id = p.id
    WHERE p.is_published = true AND p.is_featured = true
    GROUP BY p.id
    HAVING SUM(CASE WHEN v.stock_qty > 0 THEN 1 ELSE 0 END) > 0
    LIMIT 8`;

  return (
    <main className="container page-pad">
      <section
        style={{
          background: 'linear-gradient(135deg, var(--brand), var(--brand-dark))',
          color: '#fff', borderRadius: 16, padding: '36px 24px', margin: '12px 0 24px',
        }}
      >
        <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.2 }}>Fresh bedsheets, delivered to your door.</h1>
        <p style={{ margin: '10px 0 20px', opacity: 0.9, fontSize: 15 }}>
          Premium cotton & glace cotton sheets. Delivery in Hetauda from Rs. 100 · Cash on Delivery or eSewa.
        </p>
        <Link href="/products" className="btn" style={{ background: '#fff', color: 'var(--brand)' }}>
          Shop bedsheets
        </Link>
      </section>

      <h2 style={{ fontSize: 20, margin: '8px 0 12px' }}>Featured</h2>
      {products.length === 0 ? (
        <p style={{ color: 'var(--ink-soft)' }}>New bedsheets are being stocked — check back soon!</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 14 }}>
          {(products as any[]).map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </div>
      )}
    </main>
  );
}
