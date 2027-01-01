import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin', robots: { index: false, follow: false } };

/**
 * Admin layout — the ONLY render gate. Nothing inside /admin renders unless
 * the server confirms role admin|staff. Customer 404s would be even stricter,
 * but staff need direct links from notifications, so we redirect to login.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/admin');
  if (!['admin', 'staff'].includes(user.role)) {
    return (
      <main style={{ padding: 48, textAlign: 'center' }}>
        <h1>Not found.</h1>
      </main>
    );
  }
  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: 16 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <strong style={{ color: 'var(--brand)' }}>PCH Admin</strong>
        <nav style={{ display: 'flex', gap: 14, fontSize: 14 }}>
          <a href="/admin/queue">Queue</a>
          {user.role === 'admin' && <a href="/admin/products">Products</a>}
          {user.role === 'admin' && <a href="/admin/settings">Settings</a>}
        </nav>
      </header>
      {children}
    </div>
  );
}
