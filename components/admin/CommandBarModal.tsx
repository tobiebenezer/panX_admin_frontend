'use client';

import { ADMIN_NAV, CUSTOMER_NAV } from '@/lib/nav';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

interface CommandItem {
  id: string;
  category: 'Desks & Workspaces' | 'Quick Actions' | 'Entities (Customers/Tx)';
  title: string;
  subtitle: string;
  href?: string;
  action?: () => void;
}

const COMMAND_REGISTRY: CommandItem[] = [
  // Desks
  { id: 'desk-cmd', category: 'Desks & Workspaces', title: 'Command centre', subtitle: 'Work queue and provider health', href: '/admin' },
  { id: 'desk-exec', category: 'Desks & Workspaces', title: 'Executive & Stakeholder Scorecard', subtitle: 'Board metrics, gross margin, corridor economics & targets', href: '/admin/executive' },
  { id: 'desk-users', category: 'Desks & Workspaces', title: 'Customer 360 & KYB Directory', subtitle: 'Search users, tiers, risk profiles, and business accounts', href: '/admin/users' },
  { id: 'desk-recon', category: 'Desks & Workspaces', title: 'Reconciliation Desk', subtitle: 'Provider ledger vs internal ledger mismatches & stalled queue', href: '/admin/reconciliation' },
  { id: 'desk-inv', category: 'Desks & Workspaces', title: 'Investments & Custody Back Office', subtitle: 'NGX & US securities catalog, broker feeds & dividend actions', href: '/admin/investments' },
  { id: 'desk-comp', category: 'Desks & Workspaces', title: 'Compliance & AML Monitor', subtitle: 'Sanctions flags, SAR filings & STR regulatory register', href: '/admin/compliance' },
  { id: 'desk-disp', category: 'Desks & Workspaces', title: 'Disputes & Support Ops', subtitle: 'Chargebacks, stalled payouts & customer ticket resolution', href: '/admin/disputes' },
  { id: 'desk-fin', category: 'Desks & Workspaces', title: 'Treasury & Liquidity Desk', subtitle: 'Provider prefunding runways, fiat bank balances & fx spreads', href: '/admin/finance' },
  { id: 'desk-ctrl', category: 'Desks & Workspaces', title: 'Platform Control & Emergency Kill-Switches', subtitle: 'Superadmin overrides, corridor pauses & gateway breakers', href: '/admin/control-plane' },
  { id: 'desk-appr', category: 'Desks & Workspaces', title: 'Maker-Checker Approval Queue', subtitle: 'Dual authorization queue for refunds, limits & rate changes', href: '/admin/approvals' },
  { id: 'desk-eng', category: 'Desks & Workspaces', title: 'Engineering Console', subtitle: 'Dead letter replays, webhook logs, database migrations & queues', href: '/admin/engineering' },
  { id: 'desk-prod', category: 'Desks & Workspaces', title: 'Product & Comms Desk', subtitle: 'In-app announcements, email templates & conversion funnels', href: '/admin/product' },
  { id: 'desk-legal', category: 'Desks & Workspaces', title: 'Legal & Regulatory Calendar', subtitle: 'SEC/CBN reporting deadlines, policy registry & auditor access', href: '/admin/legal' },
  { id: 'desk-ppl', category: 'Desks & Workspaces', title: 'People, Access & On-Call Desk', subtitle: 'Staff RBAC directory, on-call schedules & incident rotations', href: '/admin/people' },
  { id: 'desk-audit', category: 'Desks & Workspaces', title: 'Immutable Audit Trail', subtitle: 'Tamper-evident logs of every staff action & PII access record', href: '/admin/audit-logs' },

  // Quick Actions
  { id: 'act-killswitch', category: 'Quick Actions', title: 'Emergency Kill-Switch (All Outbound Rails)', subtitle: 'Requires a second approver to halt NGN and USD payouts', href: '/admin/control-plane?action=killswitch' },
  { id: 'act-prov-switch', category: 'Quick Actions', title: 'Toggle Provider Circuit Breaker (Flutterwave / YellowCard)', subtitle: 'Reroute live traffic immediately to fallback provider', href: '/admin/providers' },
  { id: 'act-recon-run', category: 'Quick Actions', title: 'Trigger Automated Nightly Recon Batch', subtitle: 'Compare internal ledgers against DriveWealth & Anchor bank files', href: '/admin/reconciliation?trigger=auto' },

  // Sample Entities
  { id: 'ent-usr-1', category: 'Entities (Customers/Tx)', title: 'Chioma Okonjo (USR-9921)', subtitle: 'Tier 3 · KYB Director · chioma.o@meridiancorp.ng', href: '/admin/users?id=USR-9921' },
  { id: 'ent-tx-1', category: 'Entities (Customers/Tx)', title: 'TX-NGN-884210 (₦2,450,000.00)', subtitle: 'Status: PENDING_PROVIDER · Corridors: NGN ➔ USD', href: '/admin/transactions?q=TX-NGN-884210' },
  { id: 'ent-sec-1', category: 'Entities (Customers/Tx)', title: 'MTN Nigeria Communications (MTNN)', subtitle: 'NGX:MTNN · ₦245.00 · Trading Open', href: '/admin/investments?ticker=MTNN' },
];

for (const section of [...ADMIN_NAV, ...CUSTOMER_NAV]) {
  for (const entry of section.items) {
    for (const link of entry.children ?? [entry]) {
      if (!link.href || COMMAND_REGISTRY.some(item => item.href === link.href)) continue;
      COMMAND_REGISTRY.push({
        id: link.href, href: link.href, title: link.label,
        subtitle: entry.children ? entry.label : section.label,
        category: 'Desks & Workspaces',
      });
    }
  }
}

export function CommandBarModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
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

  const filtered = COMMAND_REGISTRY.filter((cmd) => {
    if (cmd.category === 'Entities (Customers/Tx)' && process.env.NEXT_PUBLIC_API_MOCK !== '1') return false;
    const q = query.toLowerCase().trim();
    if (!q) return true;
    return (
      cmd.title.toLowerCase().includes(q) ||
      cmd.subtitle.toLowerCase().includes(q) ||
      cmd.category.toLowerCase().includes(q)
    );
  });

  const handleSelect = (item: CommandItem) => {
    onClose();
    if (item.action) {
      item.action();
    } else if (item.href) {
      router.push(item.href);
    }
  };

  return (
    <dialog ref={dialog} className="command-dialog" aria-label="Search" onCancel={onClose}
      onClick={event => { if (event.target === dialog.current) onClose(); }}>
      <div className="d-flex align-items-center gap-2 p-3 border-bottom">
        <input type="text" className="form-control" placeholder="Search pages and actions"
          role="combobox" aria-label="Search pages and actions" aria-expanded={isOpen}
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
            <small className="d-block text-muted">{item.subtitle}</small>
          </div>
        ))}
      </div>
      {!filtered.length && <p className="p-3 m-0" role="status">No matches for “{query}”.</p>}
    </dialog>
  );
}
