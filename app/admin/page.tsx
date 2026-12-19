'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';

interface WorkItem {
  id: string;
  type: 'APPROVAL' | 'DISPUTE' | 'COMPLIANCE' | 'RECON' | 'TASK';
  title: string;
  entityId: string;
  assignedBy: string;
  slaTimeRemaining: string;
  isUrgent?: boolean;
  actionHref: string;
  actionLabel: string;
}

const MY_WORK_ITEMS: WorkItem[] = [
  {
    id: 'wrk-101',
    type: 'APPROVAL',
    title: 'Refund ₦2,450,000 to Chioma Okonjo',
    entityId: 'APPR-8901',
    assignedBy: 'Emeka Eze (Treasury)',
    slaTimeRemaining: '38 mins remaining',
    isUrgent: true,
    actionHref: '/admin/approvals?id=APPR-8901',
    actionLabel: 'Review approval',
  },
  {
    id: 'wrk-102',
    type: 'DISPUTE',
    title: 'Delayed USD stock settlement (DriveWealth Order #DW-4890)',
    entityId: 'DISP-4402',
    assignedBy: 'Support Escalation',
    slaTimeRemaining: '1h 45m remaining',
    actionHref: '/admin/disputes?id=DISP-4402',
    actionLabel: 'Resolve dispute',
  },
  {
    id: 'wrk-103',
    type: 'COMPLIANCE',
    title: 'Review PEP match for USR-9921',
    entityId: 'AML-3021',
    assignedBy: 'Automated AML Rule Engine',
    slaTimeRemaining: '3h 10m remaining',
    actionHref: '/admin/compliance?case=AML-3021',
    actionLabel: 'Review case',
  },
  {
    id: 'wrk-104',
    type: 'RECON',
    title: 'YellowCard USDT discrepancy (+120.50 USDT unallocated)',
    entityId: 'REC-EX-77',
    assignedBy: 'Nightly Recon Engine',
    slaTimeRemaining: 'Due Today 18:00 UTC',
    actionHref: '/admin/reconciliation?item=REC-EX-77',
    actionLabel: 'Investigate',
  },
];

const PROVIDER_STATUSES = [
  { name: 'DriveWealth LLC', service: 'US Equities & Brokerage', status: 'OPERATIONAL', breaker: 'CLOSED', latency: '142ms', success: '99.9%' },
  { name: 'YellowCard', service: 'USDT / USDC Custody & FX', status: 'OPERATIONAL', breaker: 'CLOSED', latency: '210ms', success: '99.7%' },
  { name: 'Flutterwave', service: 'NIP Bank Clearing (NGN)', status: 'LOW_RESERVE', breaker: 'CLOSED', latency: '480ms', success: '98.8%', alert: 'Runway: 6.8 days remaining' },
  { name: 'Smile Identity', service: 'BVN / NIN Biometric KYB', status: 'OPERATIONAL', breaker: 'CLOSED', latency: '195ms', success: '99.5%' },
  { name: 'Anchor Banking', service: 'USD Dedicated Accounts', status: 'OPERATIONAL', breaker: 'CLOSED', latency: '310ms', success: '99.4%' },
  { name: 'CSCS Nigeria', service: 'NGX Domestic Custody', status: 'MARKET_CLOSED', breaker: 'CLOSED', latency: '180ms', success: '100.0%' },
];

function percent(value: unknown) {
  return value == null ? '—' : `${String(value).replace(/%$/, '')}%`;
}

export default function AdminOpsDashboardPage() {
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [partial, setPartial] = useState(false);
  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);
  const [metrics, setMetrics] = useState<Record<string, string | number>>({});
  const [workItems, setWorkItems] = useState<WorkItem[]>([]);
  const [providerStatuses, setProviderStatuses] = useState<typeof PROVIDER_STATUSES>([]);
  const demo = process.env.NEXT_PUBLIC_API_MOCK === '1';

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const [dashRes, providersRes, approvalsRes, stalledRes] = await Promise.all([
        api.get('/admin/control-dashboard').catch(() => api.get('/admin/dashboard').catch(() => null)),
        api.get('/admin/providers/control-health').catch(() => api.get('/admin/providers/health').catch(() => null)),
        api.get('/admin/approvals?status=pending').catch(() => null),
        api.get('/admin/transactions/stalled').catch(() => null),
      ]);

      const rawProviders = providersRes?.providers ?? providersRes?.items;
      const approvals = approvalsRes?.items ?? approvalsRes?.approvals;
      const stalled = stalledRes?.items ?? stalledRes?.transactions;
      setPartial(!demo && (!dashRes || !Array.isArray(rawProviders) || !Array.isArray(approvals) || !Array.isArray(stalled)));
      setMetrics({
        ...(demo ? { hourly_volume: 148, success_rate: '99.6%', queue_depth: 14, stalled: 2 } : {}),
        ...dashRes, ...dashRes?.metrics,
        ...(Array.isArray(stalled) ? { stalled: stalled.length } : {}),
      });
      if (Array.isArray(rawProviders)) {
        setProviderStatuses(
          rawProviders.map((p: any) => ({
            name: p.name || p.provider_name || 'Provider',
            service: p.service || p.category || 'Rail Service',
            status: p.status || (p.is_healthy == null ? 'UNKNOWN' : p.is_healthy ? 'OPERATIONAL' : 'DEGRADED'),
            breaker: p.circuit_breaker || '—',
            latency: p.latency_ms != null ? `${p.latency_ms} ms` : '—',
            success: percent(p.success_rate),
            alert: p.alert || (p.is_degraded ? 'Degraded latency detected' : undefined),
          }))
        );
      } else {
        setProviderStatuses(demo ? PROVIDER_STATUSES : []);
      }

      const newWork: WorkItem[] = [];
      if (Array.isArray(approvals)) {
        approvals.slice(0, 3).forEach((a: any, idx: number) => {
          newWork.push({
            id: `appr-${a.id || idx}`,
            type: 'APPROVAL',
            title: `Approve ${a.action_type || a.title || 'Administrative Action'} (${a.entity_type || 'Entity'} ${a.entity_id || ''})`,
            entityId: a.id || '',
            assignedBy: a.requester_name || a.requester_email || 'Staff Officer',
            slaTimeRemaining: a.sla_remaining || '—',
            isUrgent: a.is_urgent === true,
            actionHref: `/admin/approvals?id=${encodeURIComponent(a.id || '')}`,
            actionLabel: 'Review approval',
          });
        });
      }

      if (Array.isArray(stalled)) {
        stalled.slice(0, 2).forEach((s: any, idx: number) => {
          newWork.push({
            id: `stall-${s.id || idx}`,
            type: 'TASK',
            title: `Stalled payment: ${s.currency ?? ''} ${s.amount ?? '—'} to ${s.recipient_name || 'beneficiary'}`,
            entityId: s.id || '',
            assignedBy: 'Payout Gateway Monitor',
            slaTimeRemaining: 'Immediate action',
            isUrgent: true,
            actionHref: `/admin/transactions/stalled?id=${encodeURIComponent(s.id || '')}`,
            actionLabel: 'Resolve payout',
          });
        });
      }

      setWorkItems(demo && !approvals && !stalled ? MY_WORK_ITEMS : newWork);
    } catch {
      setPartial(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);


  const visible = workItems.filter(item => filter === 'all' || (filter === 'urgent' ? item.isUrgent : item.type === 'APPROVAL'));
  const empty = loading ? 'Loading…' : partial ? 'No results in the available data.' : 'No results.';

  return (
    <main className="operations" aria-busy={loading}>
      <div className="ops-heading">
        <h1>Command centre</h1>
        <div className="ops-tools">
          <button onClick={fetchDashboardData} disabled={loading} className="btn btn-outline-secondary">
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <Link href="/admin/executive" className="btn btn-outline-secondary">Executive scorecard</Link>
          <Link href="/admin/control-plane" className="btn btn-outline-danger">Emergency controls</Link>
        </div>
      </div>
      {partial && <p role="alert" className="alert alert-warning">Some dashboard data is unavailable. Refresh to try again.</p>}
      <dl className="ops-summary">
        <div><dt>Transactions this hour</dt><dd>{metrics.hourly_volume ?? '—'}</dd></div>
        <div><dt>Success rate</dt><dd>{percent(metrics.success_rate)}</dd></div>
        <div><dt>In progress</dt><dd>{metrics.queue_depth ?? '—'}</dd></div>
        <div><dt>Stalled payments</dt><dd><Link href="/admin/transactions/stalled">{metrics.stalled ?? '—'}</Link></dd></div>
      </dl>
      <section className="ops-section" id="my-work">
        <div className="ops-heading">
          <h2>My work</h2>
          <div role="group" aria-label="Filter work" className="work-filter">
            {['all', 'approvals', 'urgent'].map(value => (
              <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value}</button>
            ))}
          </div>
        </div>
        {!visible.length && <p role="status">{empty}</p>}
        {visible.map(item => (
          <article key={item.id} className="work-row">
            <div>
              <h3>{item.title}</h3>
              <span>{item.entityId && `${item.entityId} · `}{item.assignedBy}</span>
            </div>
            <span className={item.isUrgent ? 'text-danger' : ''}>{item.slaTimeRemaining}</span>
            <div className="ops-tools">
              <button className="btn btn-light" disabled={!item.entityId} onClick={() => setNotesTarget({ id: item.entityId, title: item.title })}>Notes</button>
              <Link href={item.actionHref} className="btn btn-outline-primary">{item.actionLabel}</Link>
            </div>
          </article>
        ))}
      </section>
      <section className="ops-section">
        <div className="ops-heading">
          <h2>Provider health</h2>
          <Link href="/admin/providers">Configure breakers</Link>
        </div>
        {!providerStatuses.length ? <p>{empty}</p> : (
          <div className="table-responsive">
            <table className="table align-middle mb-0">
              <thead><tr><th>Provider</th><th>Status</th><th>Breaker</th><th>Latency</th><th>Success rate</th></tr></thead>
              <tbody>{providerStatuses.map(p => (
                <tr key={p.name}>
                  <td><strong>{p.name}</strong><span className="d-block text-muted">{p.service}</span></td>
                  <td className={p.status === 'OPERATIONAL' ? 'text-success' : ''}>{p.status.toLowerCase().replaceAll('_', ' ')}{p.alert && <span className="d-block text-danger">{p.alert}</span>}</td>
                  <td>{p.breaker.toLowerCase()}</td><td>{p.latency}</td><td>{p.success}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <nav className="ops-tools" aria-label="Workspaces">
        <Link href="/admin/users">Customer 360</Link>
        <Link href="/admin/reconciliation">Reconciliation</Link>
        <Link href="/admin/investments">Investments</Link>
        <Link href="/admin/finance">Treasury</Link>
      </nav>

      {/* Internal Notes Drawer */}
      {notesTarget && (
        <InternalNotesDrawer
          isOpen={true}
          recordId={notesTarget.id}
          recordTitle={notesTarget.title}
          onClose={() => setNotesTarget(null)}
        />
      )}
    </main>
  );
}
