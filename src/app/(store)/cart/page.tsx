import CartView from '@/components/store/CartView';

export const metadata = { title: 'Your Cart' };

export default function CartPage() {
  return (
    <main className="container page-pad" style={{ paddingTop: 8 }}>
      <h1 style={{ fontSize: 22 }}>Your Cart</h1>
      <CartView />
    </main>
  );
}
