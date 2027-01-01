import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { sql } from '@/lib/db';
import ProductDetail from '@/components/store/ProductDetail';
import { storePhone } from '@/lib/storePublicInfo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [p] = await sql`SELECT title, description FROM products WHERE slug = ${slug} AND is_published = true`;
  if (!p) return { title: 'Not found' };
  return {
    title: p.title,
    description: p.description.slice(0, 155),
    openGraph: { title: p.title, description: p.description.slice(0, 155) },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product] = await sql`
    SELECT id, slug, title, description, material, compare_at_price_npr AS "compareAtPrice"
    FROM products WHERE slug = ${slug} AND is_published = true`;
  if (!product) notFound();

  const variants = (await sql`
    SELECT id, size, color, price_npr AS price, stock_qty AS "stockQty"
    FROM product_variants WHERE product_id = ${product.id} AND is_available = true
    ORDER BY price_npr`) as any[];

  const images = (await sql`
    SELECT storage_key AS "storageKey", color, width, height
    FROM product_images WHERE product_id = ${product.id} ORDER BY sort_order`) as any[];

  const phone = await storePhone();

  return (
    <main className="container page-pad" style={{ paddingTop: 8 }}>
      <ProductDetail product={product} variants={variants} images={images} storePhone={phone} />
    </main>
  );
}
