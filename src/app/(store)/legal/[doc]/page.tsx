import { notFound } from 'next/navigation';

const DOCS: Record<string, { title: string; body: React.ReactNode }> = {
  terms: {
    title: 'Terms & Conditions',
    body: (
      <>
        <p><strong>1. Orders.</strong> Placing an order creates a request that must be confirmed by our store (physical stock verification). COD orders are confirmed by phone call. We may reject orders we cannot fulfil.</p>
        <p><strong>2. Pricing.</strong> All prices are in Nepali Rupees (NPR). Delivery charges depend on your municipality and ward and are shown before you confirm.</p>
        <p><strong>3. Payments.</strong> Cash on Delivery: pay the delivery rider on receipt. eSewa manual transfer: you must send the exact order total to our eSewa number and submit the transaction reference code. Payments are verified by our staff before dispatch. Unverified payments older than 24 hours expire the order.</p>
        <p><strong>4. Cancellation.</strong> You may cancel while the order is "Waiting for store approval". After approval, call or WhatsApp us.</p>
        <p><strong>5. Abuse.</strong> Repeated refusal of COD deliveries may result in order limits or blocking.</p>
      </>
    ),
  },
  privacy: {
    title: 'Privacy Policy',
    body: (
      <>
        <p><strong>What we collect:</strong> your phone number (for login via SMS code), delivery address (municipality, ward, tole, landmark), receiver's phone, and — if you pay via eSewa — your payment reference code and an optional screenshot of your payment receipt.</p>
        <p><strong>How we use it:</strong> only to process and deliver your order, contact you about it, and keep records required for accounting. Payment receipts are stored privately and accessible only to store staff.</p>
        <p><strong>What we never do:</strong> sell your data, share your address or phone with third parties beyond the delivery courier, or send marketing SMS.</p>
        <p><strong>Retention & deletion:</strong> order records are kept as required by law. You may request deletion of your phone number and saved addresses by contacting us — active order records are retained but personal details are minimised.</p>
      </>
    ),
  },
  returns: {
    title: 'Return, Refund & Exchange Policy',
    body: (
      <>
        <p><strong>Inspection window:</strong> inspect your parcel at delivery. You may refuse delivery if the packet is visibly damaged.</p>
        <p><strong>Exchange for wrong/mismatched items:</strong> if you receive a different color, size, or item than ordered, contact us within 7 days and we will exchange it free of charge.</p>
        <p><strong>Condition:</strong> items must be unused, unwashed, and in original packaging with tags intact.</p>
        <p><strong>Refunds:</strong> for eSewa payments on rejected or returned orders, refunds are made to the same eSewa number within 3–5 working days after our inspection. COD orders are refunded via eSewa transfer after the returned item passes inspection.</p>
      </>
    ),
  },
};

export function generateStaticParams() {
  return Object.keys(DOCS).map((doc) => ({ doc }));
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const entry = DOCS[doc];
  if (!entry) notFound();
  return (
    <main className="container" style={{ maxWidth: 680, paddingTop: 16, paddingBottom: 64 }}>
      <h1 style={{ fontSize: 22 }}>{entry.title}</h1>
      <div style={{ fontSize: 15, color: 'var(--ink-soft)', lineHeight: 1.7 }}>{entry.body}</div>
    </main>
  );
}
