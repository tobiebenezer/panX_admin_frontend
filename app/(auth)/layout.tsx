'use client';

/* Auth split-screen layout: form and exchange illustration.
 * Redirects signed-in users to the dashboard. */

import { ReactNode, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getAccessToken } from '@/lib/api';

export default function AuthLayout({ children }: { children: ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    if (getAccessToken()) router.replace('/');
  }, [router]);

  return (
    <main className="access">
      <section className="access-form">
        <div className="access-content">
          <Link href="/" className="access-brand">
            <img src="/branding/kobotap-wordmark-color.svg" alt="Kobotap" />
          </Link>
          {children}
        </div>
      </section>
      <aside className="access-art">
        <div className="access-copy">
          <h2>Move money <span>across Africa</span></h2>
          <p>Exchange crypto for local currency and send payouts to bank accounts or mobile wallets.</p>
        </div>
        <svg viewBox="0 0 800 800" aria-hidden="true">
          <circle cx="400" cy="400" r="364" fill="none" stroke="#beffdc" strokeOpacity=".2" />
          <circle cx="400" cy="400" r="413" fill="none" stroke="#beffdc" strokeOpacity=".14" />
          <image href="/branding/globe.svg" width="800" height="800" />
          <g fill="none" stroke="#d7ffb8" strokeWidth="2">
            <path d="M354 421 Q120 50 59 307 M354 421 Q449 203 542 417 Q700 72 771 270 M354 421 Q540 311 514 557" />
          </g>
          {[[354,421],[542,417],[514,557]].map(([x,y]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <circle r="16" fill="#063b30" stroke="#acffad" />
              <circle r="7" fill="#d3ff94" />
            </g>
          ))}
        </svg>
      </aside>
    </main>
  );
}
