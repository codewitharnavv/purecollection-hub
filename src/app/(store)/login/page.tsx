import LoginFlow from '@/components/store/LoginFlow';

export const metadata = { title: 'Login' };

export default function LoginPage() {
  return (
    <main className="container" style={{ maxWidth: 420, paddingTop: 24 }}>
      <LoginFlow />
    </main>
  );
}
