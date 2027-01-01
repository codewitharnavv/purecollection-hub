import type { MetadataRoute } from 'next';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.SITE_ORIGIN || 'http://localhost:3000';
  let products: { slug: string; updated_at: Date }[] = [];
  try {
    products = await sql`SELECT slug, updated_at FROM products WHERE is_published = true`;
  } catch {}
  return [
    { url: base, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/products`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/legal/terms`, priority: 0.3 },
    { url: `${base}/legal/privacy`, priority: 0.3 },
    { url: `${base}/legal/returns`, priority: 0.3 },
    ...products.map((p) => ({
      url: `${base}/products/${p.slug}`,
      lastModified: p.updated_at,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
