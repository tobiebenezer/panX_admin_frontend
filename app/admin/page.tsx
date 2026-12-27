'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';

interface Task {
  id: string;
  title: string;
  detail: string;
  kind: 'Approvals' | 'Stalled';
  urgent: boolean;
  href: string;
}

const filters = ['All', 'Stalled', 'Approvals'] as const;
const queues = [
  ['stalled_transactions', 'Stalled payments', 'transactions/stalled', 'alert-circle'],
  ['pending_approvals', 'Approvals', 'approvals', 'checklist'],
  ['pending_kyc_reviews', 'Verification', 'kyc', 'scan'],
  ['open_disputes', 'Open disputes', 'disputes', 'headset'],
];

export default function AdminOpsDashboardPage() {
  const [filter, setFilter] = useState<typeof filters[number]>('All');
  const [loading, setLoading] = useState(true);
  const [partial, setPartial] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [notes, setNotes] = useState<Task | null>(null);
  const [metrics, setMetrics] = useState<Record<string, string | number>>({});
  const [tasks, setTasks] = useState<Task[]>([]);
  const [revision, refresh] = useState(0);
  const [limit, setLimit] = useState(8);

  useEffect(() => {
    let active = true;
    setLoading(true);
    let firstError: string | null = null;
    const captureErr = (err: any) => {
      if (!firstError) firstError = err?.payload?.error || err?.message || null;
      return null;
    };
    Promise.all([
      api.get('/admin/control-dashboard').catch(captureErr),
      api.get('/admin/approvals?status=pending&limit=50').catch(captureErr),
      api.get('/admin/transactions/stalled').catch(captureErr),
    ]).then(([dashboard, requests, payments]) => {
      if (!active) return;
      const approvals = listOf(requests, 'items', 'approvals');
      const stalled = listOf(payments, 'transactions', 'items');
      setPartial(!dashboard || !requests || !payments);
      setErrorDetail(firstError);
      setMetrics({
        ...dashboard,
        stalled_transactions: dashboard?.stalled_transactions ?? payments?.total ?? (payments ? stalled.length : '—'),
        pending_approvals: dashboard?.pending_approvals ?? requests?.total ?? (requests ? approvals.length : '—'),
      });
      const work: Task[] = [];
      for (const tx of stalled) {
        work.push({
          id: tx.id, kind: 'Stalled', urgent: true,
          title: [tx.output_currency || tx.currency, tx.output_amount ?? tx.amount, tx.recipient_name].filter(Boolean).join(' ') || 'Stalled payment',
          detail: tx.failure_reason || tx.failure_code || 'Stalled payment',
          href: `/admin/transactions/stalled?id=${encodeURIComponent(tx.id)}`,
        });
      }
      for (const item of approvals) {
        if (item.status && String(item.status).toLowerCase() !== 'pending') continue;
        work.push({
          id: item.id, kind: 'Approvals', urgent: !!item.is_urgent,
          title: item.title || [item.action_type?.replaceAll('_', ' '), item.entity_id].filter(Boolean).join(' ') || 'Approval',
          detail: item.sla_remaining || item.requester_name || item.maker_name || 'Approval',
          href: `/admin/approvals?id=${encodeURIComponent(item.id)}`,
        });
      }
      setTasks(work.sort((a, b) => Number(b.urgent) - Number(a.urgent)));
      setLoading(false);
    });
    return () => { active = false; };
  }, [revision]);

  const visible = tasks.filter(t => filter === 'All' || t.kind === filter);
  return (
    <main className="operations" aria-label="Backoffice" aria-busy={loading}>
      <nav className="queue-counts" aria-label="Pending work">
        {queues.map(([key, label, route, icon]) => (
          <Link key={key} href={`/admin/${route}`}>
            <i className={`ti ti-${icon}`} aria-hidden="true" />
            {label}
            <strong>{metrics[key] ?? '—'}</strong>
          </Link>
        ))}
      </nav>
      <section className="ops-section" id="my-work">
        <div className="queue-header">
          <h2>Payments & approvals</h2>
          <div role="group" aria-label="Filter work" className="work-filter">
            {filters.map(value => (
              <button key={value} aria-pressed={filter === value} onClick={() => { setFilter(value); setLimit(8); }}>{value}</button>
            ))}
          </div>
          <button className="btn btn-light btn-icon" aria-label="Refresh queue" title="Refresh" disabled={loading}
            onClick={() => refresh(n => n + 1)}><i className="ti ti-refresh" /></button>
        </div>
        {partial && <p role="alert" className="text-danger">Some data is unavailable{errorDetail ? `: ${errorDetail}` : ''}. Refresh to retry.</p>}
        {!visible.length && <p role="status">{loading ? 'Loading…' : partial ? 'No results available.' : 'No pending tasks.'}</p>}
        {visible.slice(0, limit).map(task => (
          <article key={`${task.kind}-${task.id}`} className="queue-row">
            <Link href={task.href}>
              <i aria-hidden="true" className={`ti ${task.urgent ? 'ti-alert-circle' : 'ti-checklist'}`} />
              <div>
                <h3>{task.title}</h3>
                <span>{task.urgent && task.kind === 'Approvals' && 'Urgent · '}{task.detail} · {task.id}</span>
              </div>
              <strong>{task.kind === 'Stalled' ? 'Resolve' : 'Review'}</strong>
              <i className="ti ti-chevron-right" aria-hidden="true" />
            </Link>
            <button className="btn btn-icon" title="Notes" aria-label={`Notes for ${task.id}`} onClick={() => setNotes(task)}>
              <i className="ti ti-notes" />
            </button>
          </article>
        ))}
        {visible.length > limit && <button className="btn btn-link" onClick={() => setLimit(n => n + 8)}>Show more</button>}
      </section>
      {notes && <InternalNotesDrawer isOpen recordId={notes.id} recordTitle={notes.title} onClose={() => setNotes(null)} />}
    </main>
  );
}
