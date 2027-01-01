import { Suspense } from 'react';
import ProductBrowser from '@/components/store/ProductBrowser';

export const metadata = { title: 'Shop Bedsheets' };

export default function ProductsPage() {
  return (
    <main className="container page-pad" style={{ paddingTop: 8 }}>
      <h1 style={{ fontSize: 22, margin: '8px 0 16px' }}>All Bedsheets</h1>
      <Suspense fallback={<div className="skeleton" style={{ height: 300 }} />}>
        <ProductBrowser />
      </Suspense>
    </main>
  );
}
