import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import SessionBadge from '@/components/store/SessionBadge';

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  return (
    <>
      <header className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px' }}>
        <Link href="/" style={{ fontWeight: 800, fontSize: 18, color: 'var(--brand)' }}>
          Pure Collection Hub
        </Link>
        <nav style={{ display: 'flex', gap: 16, alignItems: 'center', fontSize: 14 }}>
          <Link href="/products">Shop</Link>
          <Link href="/orders">My Orders</Link>
          <SessionBadge loggedIn={!!user} phoneMasked={user ? maskPhone(user.phoneE164) : null} />
        </nav>
      </header>
      {children}
      <footer className="container" style={{ padding: '32px 16px 48px', fontSize: 13, color: 'var(--ink-soft)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
          <Link href="/legal/terms">Terms & Conditions</Link>
          <Link href="/legal/privacy">Privacy Policy</Link>
          <Link href="/legal/returns">Return & Refund Policy</Link>
        </div>
        <p style={{ marginTop: 12 }}>© {new Date().getFullYear()} Pure Collection Hub · Hetauda, Nepal</p>
      </footer>
    </>
  );
}

function maskPhone(e164: string) {
  return e164.replace(/(\d{2})\d+(\d{2})$/, '$1******$2');
}
