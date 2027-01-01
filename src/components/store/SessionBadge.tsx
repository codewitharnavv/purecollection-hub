'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function SessionBadge({ loggedIn, phoneMasked }: { loggedIn: boolean; phoneMasked: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (!loggedIn) {
    return <Link href="/login" className="btn btn-primary" style={{ padding: '8px 16px', minHeight: 40, fontSize: 14 }}>Login</Link>;
  }
  return (
    <button
      className="btn btn-outline"
      style={{ padding: '8px 16px', minHeight: 40, fontSize: 14 }}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch('/api/auth/logout', { method: 'POST' });
        router.push('/');
        router.refresh();
      }}
    >
      {phoneMasked} · Logout
    </button>
  );
}
