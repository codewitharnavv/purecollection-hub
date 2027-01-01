import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_ORIGIN || 'http://localhost:3000'),
  title: { default: 'Pure Collection Hub — Bedsheets in Hetauda', template: '%s · Pure Collection Hub' },
  description:
    'Premium cotton, glace cotton & microfiber bedsheets delivered across Hetauda and all Nepal. Cash on delivery or eSewa.',
  openGraph: {
    type: 'website',
    siteName: 'Pure Collection Hub',
    title: 'Pure Collection Hub — Bedsheets in Hetauda',
    description: 'Premium bedsheets delivered across Nepal. COD & eSewa accepted.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#7c2d5b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
