import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import OrderTracking from '@/components/store/OrderTracking';
import { storePhone } from '@/lib/storePublicInfo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Order Tracking' };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=/orders/${id}`);
  const phone = await storePhone();
  return (
    <main className="container page-pad" style={{ paddingTop: 8 }}>
      <OrderTracking orderId={id} storePhone={phone} />
    </main>
  );
}
