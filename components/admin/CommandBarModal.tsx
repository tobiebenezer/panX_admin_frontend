'use client';

import { ADMIN_NAV, CUSTOMER_NAV, DEV_NAV, INVESTMENT_NAV, BILL_NAV, isBillRoute } from '@/lib/nav';
import { useState, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const aliases: Record<string, string> = {
  '/admin': 'backoffice overview dashboard home',
  '/admin/bills': 'bill payments overview dashboard',
  '/admin/bills/payments': 'receipts meter phone reference',
  '/admin/bills/billers': 'airtime data cable electricity internet education',
  '/admin/bills/providers': 'bills routing failover',
  '/admin/bills/exceptions': 'failed refunds reversals reconciliation',
  '/admin/pricing/bills': 'rates commission discounts margin calculator',
  '/admin/investments': 'portfolio management holdings performance allocation AUM',
  '/admin/investments/orders': 'buy sell trades failed orders',
  '/admin/investments/console': 'customers investors portfolio accounts',
  '/admin/investments/securities': 'stocks tickers symbols',
  '/admin/investments/reconciliation': 'discrepancies holdings mismatch',
  '/admin/engineering': 'engineering jobs workers dead letter queue DLQ feature flags migrations',
  '/admin/observability': 'dev console errors telemetry systems',
  '/admin/control-plane': 'kill switches breakers pause outbound config',
  '/admin/providers': 'routing failover chains',
  '/admin/kyc': 'KYC identity',
  '/admin/users': 'KYB users',
  '/admin/compliance': 'AML screening sanctions',
  '/admin/executive': 'executive board',
  '/admin/rbac': 'RBAC access',
  '/admin/people': 'on-call duty',
  '/admin/pricing': 'FX pricing',
  '/admin/finance': 'balances liquidity',
};

const pages = [...ADMIN_NAV, ...DEV_NAV, ...INVESTMENT_NAV, ...CUSTOMER_NAV].flatMap(section =>
  section.items.flatMap(item => (item.children ?? [item]).map(link => ({
    href: link.href!, title: ['Clients', 'Analytics'].includes(link.label) ? `Portfolio ${link.label.toLowerCase()}` : link.label, group: item.children ? item.label : section.label,
  }))));
pages.push(
  ...BILL_NAV[0].items.map(item => ({ href: item.href!, group: 'Bill payments',
    title: item.label === 'Overview' ? 'Bill payments overview' : item.label === 'Billers' ? 'Billers' : `Bill ${item.label.toLowerCase()}` })),
  { href: '/admin/transactions/stalled', title: 'Stalled payments', group: 'Transactions' },
  { href: '/admin/profile', title: 'Staff profile', group: 'Administration' },
);
const COMMAND_REGISTRY = pages.map(({ href, title, group }) => ({
  id: href, href, title: href.startsWith('/admin') ? title : `Client: ${title}`,
  keywords: [title, group, href, aliases[href]].join(' ').toLowerCase(),
}));

export function CommandBarModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const path = usePathname() || '';
  const inInvestments = path.startsWith('/admin/investments');
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const element = dialog.current!;
    element.showModal();
    element.querySelector('input')?.focus();
    return () => element.close();
  }, [isOpen]);

  useEffect(() => {
    dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, query]);

  const q = query.toLowerCase().trim();
  const filtered = COMMAND_REGISTRY.filter(item => q
    ? q.split(/\s+/).every(word => item.keywords.includes(word))
    : isBillRoute(path) ? isBillRoute(item.href) : inInvestments ? item.href.startsWith('/admin/investments') : item.href.startsWith('/admin') && !item.href.startsWith('/admin/investments/'))
    .sort((a, b) => Number(b.title.toLowerCase().startsWith(q)) - Number(a.title.toLowerCase().startsWith(q)));

  const handleSelect = (item: typeof COMMAND_REGISTRY[number]) => {
    onClose();
    router.push(item.href);
  };

  return (
    <dialog ref={dialog} className="command-dialog" aria-label="Search" onCancel={onClose}
      onClick={event => { if (event.target === dialog.current) onClose(); }}>
      <div className="d-flex align-items-center gap-2 p-3 border-bottom">
        <input type="text" className="form-control" placeholder="Search"
          role="combobox" aria-label="Search" aria-expanded={isOpen}
          aria-controls="command-results" aria-activedescendant={filtered.length ? `result-${selectedIndex}` : undefined}
          value={query} onChange={event => { setQuery(event.target.value); setSelectedIndex(0); }}
          onKeyDown={event => {
            if (!filtered.length) return;
            if (event.key === 'Enter') handleSelect(filtered[selectedIndex]);
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setSelectedIndex(index => (index + step + filtered.length) % filtered.length);
            }
          }} />
        <button className="btn btn-light" onClick={onClose}>Close</button>
      </div>
      <div role="listbox" id="command-results" aria-label="Results">
        {filtered.map((item, index) => (
          <div role="option" id={`result-${index}`} key={item.id} aria-selected={selectedIndex === index}
            onClick={() => handleSelect(item)}>
            <strong>{item.title}</strong>
          </div>
        ))}
      </div>
      {!filtered.length && <p className="p-3 m-0" role="status">No matches for “{query}”.</p>}
    </dialog>
  );
}
