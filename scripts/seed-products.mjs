#!/usr/bin/env node
// Seed 10 catalog products (placeholder data — edit names/prices in Admin → Products).
// Idempotent: skips products whose slug already exists. Run: npm run db:seed-products
import 'dotenv/config';
import postgres from 'postgres';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL missing');
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });

const PRODUCTS = [
  { slug: 'premium-glace-cotton-bedsheet-king', title: 'Premium Glace Cotton Bedsheet — King', material: 'Glace Cotton', price: 2450, compare: 2900, desc: 'Silky-soft glace cotton king bedsheet with 2 matching pillow covers. Deep pockets fit thick mattresses. Wrinkle-resistant with a subtle sheen. Color-fast, machine washable.', colors: ['Sky Blue', 'Rose Pink', 'Ivory White', 'Teal Green'], sizes: ['King'], featured: true },
  { slug: 'pure-cotton-double-bedsheet-floral', title: 'Pure Cotton Double Bedsheet — Floral Print', material: 'Cotton', price: 1450, compare: 1799, desc: 'Breathable 100% cotton double bedsheet with two pillow covers. Soft on skin, ideal for everyday use and Kathmandu summers. Fade-resistant floral print.', colors: ['Sky Blue', 'Maroon', 'Ivory White'], sizes: ['Double'], featured: true },
  { slug: 'glace-cotton-queen-set-solid', title: 'Glace Cotton Queen Bedsheet Set — Solid', material: 'Glace Cotton', price: 1990, compare: null, desc: 'Queen-size glace cotton set with 2 pillow covers. Elegant solid colors, deep 15" pockets, easy care. A guest-room favorite.', colors: ['Teal Green', 'Grey', 'Beige'], sizes: ['Queen'], featured: true },
  { slug: 'microfiber-everyday-double-set', title: 'Everyday Microfiber Double Bedsheet Set', material: 'Microfiber', price: 950, compare: 1200, desc: 'Budget-friendly microfiber double set with 2 pillow covers. Lightweight, quick-dry, durable for daily use. Great for rentals and hostels.', colors: ['Navy Blue', 'Beige'], sizes: ['Double'], featured: true },
  { slug: 'pure-cotton-single-bedsheet-basic', title: 'Pure Cotton Single Bedsheet — Basic', material: 'Cotton', price: 850, compare: null, desc: 'Single cotton bedsheet with 1 pillow cover. Soft, breathable, easy wash. Perfect for single beds, dorms, and kids rooms.', colors: ['Sky Blue', 'Rose Pink', 'Grey'], sizes: ['Single'], featured: false },
  { slug: 'glace-cotton-double-bedsheet-premium', title: 'Glace Cotton Double Bedsheet — Premium', material: 'Glace Cotton', price: 1690, compare: 1990, desc: 'Double glace cotton bedsheet with 2 pillow covers. Premium sheen finish, color-locked dyes, deep pockets. Our best seller in Hetauda.', colors: ['Maroon', 'Teal Green', 'Ivory White'], sizes: ['Double'], featured: true },
  { slug: 'cotton-queen-bedsheet-rajrang', title: 'Cotton Queen Bedsheet — Rajrang Print', material: 'Cotton', price: 1650, compare: null, desc: 'Queen cotton bedsheet with traditional Rajrang print and 2 pillow covers. Soft hand-feel, vibrant colors that survive repeated washes.', colors: ['Maroon', 'Navy Blue'], sizes: ['Queen'], featured: false },
  { slug: 'microfiber-single-bedsheet-hostel-pack', title: 'Microfiber Single Bedsheet — Hostel Pack', material: 'Microfiber', price: 690, compare: 890, desc: 'Single microfiber bedsheet with 1 pillow cover. Tough weave, quick-dry, low price. Built for hostels, staff quarters, and daily churn.', colors: ['Navy Blue', 'Grey'], sizes: ['Single'], featured: false },
  { slug: 'glace-cotton-king-bedsheet-deluxe', title: 'Glace Cotton King Bedsheet — Deluxe', material: 'Glace Cotton', price: 2650, compare: 3100, desc: 'Deluxe king glace cotton set with 2 pillow covers. Extra-deep pockets, heavy 220 GSM fabric, rich saturated colors. Our finest bedsheet.', colors: ['Ivory White', 'Teal Green', 'Maroon'], sizes: ['King'], featured: false },
  { slug: 'pure-cotton-double-bedsheet-stripe', title: 'Pure Cotton Double Bedsheet — Stripe', material: 'Cotton', price: 1350, compare: 1590, desc: 'Double cotton bedsheet with classic stripe weave and 2 pillow covers. Crisp, cool, and breathable — a hotel-style feel at home.', colors: ['Sky Blue', 'Grey', 'Beige'], sizes: ['Double'], featured: false },
];

await sql.begin(async (tx) => {
  for (const p of PRODUCTS) {
    const [existing] = await tx`SELECT id FROM products WHERE slug = ${p.slug}`;
    if (existing) { console.log('skip (exists):', p.slug); continue; }
    const [prod] = await tx`
      INSERT INTO products (slug, title, description, material, compare_at_price_npr, is_published, is_featured)
      VALUES (${p.slug}, ${p.title}, ${p.desc}, ${p.material}, ${p.compare}, true, ${p.featured})
      RETURNING id`;
    for (const ci of p.colors) {
      for (const [si, size] of p.sizes.entries()) {
        await tx`
          INSERT INTO product_variants (product_id, size, color, price_npr, stock_qty)
          VALUES (${prod.id}, ${size}, ${ci}, ${p.price}, ${10})`;
      }
    }
    console.log('added:', p.title);
  }
});
console.log('Product seeding complete.');
await sql.end();
