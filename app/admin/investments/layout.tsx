'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { investmentGroup } from '@/lib/nav';

export default function InvestmentLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname().replace(/\/+$/, '');
  const group = investmentGroup(path);
  return (
    <div className="investment-workspace record-list">
      {group?.label === 'Exceptions' && (
        <nav className="investment-tabs" aria-label="Exceptions">
          <Link href="/admin/investments/disputes" aria-current="page">Disputes</Link>
          <Link href="/admin/investments/orders?preview=1&status=FAILED">Failed orders</Link>
          <Link href="/admin/investments/reconciliation?open=1">Mismatches</Link>
        </nav>
      )}
      {group && group.items.length > 1 && (
        <nav aria-label={group.label} className="investment-tabs">
          {group.items.map(item => (
            <Link key={item.href} href={item.href!} aria-current={item.href === path ? 'page' : undefined}>
              {item.label}
            </Link>
          ))}
        </nav>
      )}
      {children}
    </div>
  );
}
