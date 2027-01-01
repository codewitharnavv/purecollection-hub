'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { storePhoneClient } from '@/lib/storePhoneClient';

/**
 * Phone + OTP login.
 * - one-time-code autofill, 6-digit paste support
 * - resend cooldown timer
 * - "edit number" escape hatch
 * - delayed SMS fallback → WhatsApp the store
 */
export default function LoginFlow() {
  const router = useRouter();
  const search = useSearchParams();
  const next_ = search.get('next') || '/';

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showSmsDelayed, setShowSmsDelayed] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'code') setShowSmsDelayed(false), codeRef.current?.focus();
  }, [step]);

  const requestOtp = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Could not send code.'); return; }
      setStep('code');
      setCooldown(data.resendAfter || 45);
      // delayed-SMS hint appears after 30s
      setTimeout(() => setShowSmsDelayed(true), 30_000);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Wrong code.'); return; }
      router.push(next_);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const storePhone = storePhoneClient();

  return (
    <div className="card" style={{ padding: 24 }}>
      {step === 'phone' ? (
        <>
          <h1 style={{ fontSize: 20, margin: '0 0 6px' }}>Login with phone</h1>
          <p style={{ color: 'var(--ink-soft)', fontSize: 14, margin: '0 0 12px' }}>
            We'll text you a 6-digit code. No password needed.
          </p>
          <label className="label" htmlFor="phone">Phone number</label>
          <input
            id="phone" className="input" type="tel" inputMode="tel"
            placeholder="98XXXXXXXX" value={phone} autoComplete="tel"
            onChange={(e) => setPhone(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && phone.length >= 9 && !busy && requestOtp()}
          />
          {error && <div className="error-box">{error}</div>}
          <button
            className="btn btn-primary btn-block" style={{ marginTop: 16 }}
            disabled={phone.replace(/\D/g, '').length < 9 || busy} onClick={requestOtp}
          >
            {busy ? 'Sending…' : 'Send code'}
          </button>
        </>
      ) : (
        <>
          <h1 style={{ fontSize: 20, margin: '0 0 6px' }}>Enter the code</h1>
          <p style={{ color: 'var(--ink-soft)', fontSize: 14, margin: '0 0 12px' }}>
            Sent to {phone} ·{' '}
            <button style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600, padding: 0 }} onClick={() => setStep('phone')}>
              edit number
            </button>
          </p>
          <input
            ref={codeRef}
            className="input" type="text" inputMode="numeric" autoComplete="one-time-code"
            placeholder="••••••" maxLength={6} value={code} aria-label="6-digit code"
            style={{ textAlign: 'center', fontSize: 24, letterSpacing: 8 }}
            onChange={(e) => {
              // support SMS autofill and pasted codes
              const v = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(v);
              if (v.length === 6) verify();
            }}
            onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && !busy && verify()}
          />
          {error && <div className="error-box">{error}</div>}
          <button className="btn btn-primary btn-block" style={{ marginTop: 16 }} disabled={code.length !== 6 || busy} onClick={verify}>
            {busy ? 'Checking…' : 'Verify & login'}
          </button>
          <button
            className="btn btn-outline btn-block" style={{ marginTop: 10 }}
            disabled={cooldown > 0 || busy} onClick={requestOtp}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
          </button>
          {showSmsDelayed && (
            <div className="info-box" style={{ marginTop: 12 }}>
              SMS taking long? NTC/Ncell can be slow.{' '}
              {storePhone && (
                <a href={`https://wa.me/${storePhone.replace('+', '')}`} target="_blank" rel="noopener" style={{ fontWeight: 600 }}>
                  Message us on WhatsApp
                </a>
              )}{' '}for help logging in.
            </div>
          )}
        </>
      )}
    </div>
  );
}
