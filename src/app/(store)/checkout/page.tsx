import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import CheckoutFlow from '@/components/store/CheckoutFlow';
import { storePhone } from '@/lib/storePublicInfo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Checkout' };

export default async function CheckoutPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/checkout');
  const phone = await storePhone();
  return (
    <main className="container page-pad" style={{ paddingTop: 8 }}>
      <h1 style={{ fontSize: 22 }}>Checkout</h1>
      <CheckoutFlow storePhone={phone} />
    </main>
  );
}
