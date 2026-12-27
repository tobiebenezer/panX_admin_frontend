'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Modal, PageHeader } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams, inDateRange } from '@/lib/dateFilter';
import { useToast } from '@/components/Toast';
import { useUser } from '@/lib/auth';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';

interface ApprovalRequest {
  id: string;
  action_type: string;
  title: string;
  target_entity: string;
  maker_name: string;
  maker_id: string;
  impact_level: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  created_at: string;
  reason: string;
  rejection_reason?: string;
  details?: Record<string, any>;
}

type Status = ApprovalRequest['status'];

function normalize(item: Record<string, any>): ApprovalRequest {
  const action = String(item.action_type || 'Request').replaceAll('_', ' ');
  return {
    ...item,
    id: item.id,
    action_type: action,
    title: item.title || action.charAt(0).toUpperCase() + action.slice(1),
    status: item.status?.toUpperCase(),
    maker_id: item.maker_id ?? item.requested_by,
    maker_name: item.maker_name || item.requester_name || item.requester_email || item.requested_by,
    created_at: item.created_at ?? item.requested_at,
    target_entity: item.target_entity || [item.entity_type, item.entity_id].filter(Boolean).join(' '),
    reason: item.reason ?? item.payload?.reason,
    impact_level: item.impact_level,
    details: item.details ?? item.payload,
  };
}

export default function AdminApprovalsPage() {
  const { toast } = useToast();
  const { user } = useUser();
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [status, setStatus] = useState<Status>('PENDING');
  const [query, setQuery] = useState('');
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);
  const [selected, setSelected] = useState<ApprovalRequest | null>(null);
  const [notes, setNotes] = useState<ApprovalRequest | null>(null);
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const opened = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ status: status.toLowerCase(), limit: '50', offset: String(offset) });
    appendDateParams(params, dateRange);
    api.get(`/admin/approvals?${params.toString()}`)
      .then(res => {
        if (!active) return;
        const rows = listOf<Record<string, any>>(res, 'items', 'approvals').map(normalize)
          .filter(item => item.status === status && inDateRange(item.created_at, dateRange));
        setApprovals(rows);
        setTotal(res.total ?? rows.length);
        if (!opened.current) {
          const id = new URLSearchParams(location.search).get('id');
          setSelected(rows.find(item => item.id === id) ?? null);
          opened.current = true;
        }
      })
      .catch(() => { if (active) setError('Could not load requests. Refresh to try again.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, revision, offset, dateRange]);

  function close() {
    setSelected(null);
    setRejecting(false);
    setReason('');
  }

  const self = selected?.maker_id === user?.id;
  const canApprove = !!user?.id && !!selected?.maker_id && !self;
  async function decide(action: 'approve' | 'reject') {
    if (!selected || saving || selected.status !== 'PENDING') return;
    if (action === 'approve' ? !canApprove : !reason.trim()) return;
    setSaving(true);
    try {
      await api.post(`/admin/approvals/${encodeURIComponent(selected.id)}/${action}`,
        action === 'reject' ? { reason: reason.trim() } : {});
      toast('success', action === 'approve' ? 'Request approved.' : 'Request rejected.');
      close();
      if (offset && approvals.length === 1) setOffset(offset - 50);
      refresh(value => value + 1);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not save the decision.');
    } finally {
      setSaving(false);
    }
  }

  const visible = approvals.filter(item => [item.id, item.title, item.maker_name, item.target_entity]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <main className="desk">
      <PageHeader title="Approvals" actions={<>
        <button className="btn btn-outline-secondary" disabled={loading} aria-label="Refresh" title="Refresh" onClick={() => refresh(v => v + 1)}><i className="ti ti-refresh" /></button>
        <Link className="btn btn-outline-secondary" href="/admin/audit-logs">Audit log</Link>
      </>} />
      <section className="ops-section">
        <div className="ops-heading">
          <div className="work-filter" role="group" aria-label="Request status">
            {(['PENDING', 'APPROVED', 'REJECTED'] as const).map(value => (
              <button key={value} aria-pressed={status === value} onClick={() => {
                setStatus(value); setOffset(0); setQuery('');
              }}>{value.toLowerCase()}</button>
            ))}
          </div>
          <DateRangeFilter
            value={dateRange}
            ariaLabel="Filter approvals by date"
            onChange={(next) => { setOffset(0); setDateRange(next); }}
          />
          <input type="search" className="form-control approval-search" aria-label="Search requests on this page"
            placeholder="Search by requester email, action, or ID" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        {loading || error || !visible.length ? (
          <p className="text-muted py-4 text-center" role="status">{loading ? 'Loading requests…' : error ||
            (query ? 'No matching requests.' : `No ${status.toLowerCase()} requests.`)}</p>
        ) : visible.map(item => (
          <article key={item.id} className="work-row approval-row">
            <div>
              <h2>{item.title}</h2>
              <span>{item.id}</span>
            </div>
            <div>{item.maker_name}<br />{fmtDate(item.created_at, true)}</div>
            <div className="ops-tools">
              <button className="btn btn-icon" title="Notes" aria-label={`Notes for ${item.id}`} onClick={() => setNotes(item)}><i className="ti ti-notes" /></button>
              <button className="btn btn-outline-primary" onClick={() => setSelected(item)}>{status === 'PENDING' ? 'Review' : 'Details'}</button>
            </div>
          </article>
        ))}
        {!loading && !error && total > 50 && <div className="ops-tools py-2">
          <button className="btn btn-light" disabled={!offset} onClick={() => setOffset(offset - 50)}>Previous</button>
          {offset + 1}–{Math.min(offset + 50, total)} of {total}
          <button className="btn btn-light" disabled={offset + 50 >= total} onClick={() => setOffset(offset + 50)}>Next</button>
        </div>}
      </section>
      {selected && <Modal open title={selected.id} onClose={() => { if (!saving) close(); }}>
        <h2 className="fs-18">{selected.title}</h2>
        {selected.reason && <p>{selected.reason}</p>}
        <dl className="review-fields">
          <dt>Requested by</dt><dd>{selected.maker_name}</dd>
          <dt>Target</dt><dd>{selected.target_entity || '—'}</dd>
          {selected.impact_level && <><dt>Impact</dt><dd>{selected.impact_level}</dd></>}
          {selected.rejection_reason && <><dt>Rejection reason</dt><dd>{selected.rejection_reason}</dd></>}
          {Object.entries(selected.details ?? {}).filter(([key]) => key !== 'reason').map(([key, value]) => (
            <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></div>
          ))}
        </dl>
        {selected.status === 'PENDING' && <>
          {!canApprove && <p role="status">{self ? 'Another reviewer must approve your request.' : 'Reviewer or requester identity unavailable.'}</p>}
          {rejecting && <label className="form-label w-100">Reason for rejection
            <textarea className="form-control mt-2" autoFocus required value={reason} onChange={e => setReason(e.target.value)} />
          </label>}
          <div className="ops-tools justify-content-end border-top pt-3 mt-3">
            {rejecting ? <>
              <button className="btn btn-light" disabled={saving} onClick={() => setRejecting(false)}>Back</button>
              <button className="btn btn-danger" disabled={saving || !reason.trim()} onClick={() => decide('reject')}>Confirm rejection</button>
            </> : <>
              <button className="btn btn-outline-danger" disabled={saving} onClick={() => setRejecting(true)}>Reject</button>
              <button className="btn btn-primary" disabled={saving || !canApprove} onClick={() => decide('approve')}>Approve and execute</button>
            </>}
          </div>
        </>}
      </Modal>}
      {notes && <InternalNotesDrawer isOpen recordId={notes.id} recordTitle={notes.title} onClose={() => setNotes(null)} />}
    </main>
  );
}
