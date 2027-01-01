import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import OrdersList from '@/components/store/OrdersList';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My Orders' };

export default async function OrdersPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/orders');
  return (
    <main className="container page-pad" style={{ paddingTop: 8 }}>
      <h1 style={{ fontSize: 22 }}>My Orders</h1>
      <OrdersList />
    </main>
  );
}
