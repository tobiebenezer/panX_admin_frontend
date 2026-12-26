'use client';

import { useCallback, useEffect, useState, FormEvent } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Card, DataTable, ErrorState, Modal, PageHeader, StatusPill } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { SystemArchitectureTelemetryView } from '@/components/admin/observability/SystemArchitectureTelemetryView';

export default function AdminObservabilityPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'overview' | 'daemons_circuits'>('overview');

  const [summary, setSummary] = useState<any | null>(null);
  const [services, setServices] = useState<any[] | null>(null);
  const [errors, setErrors] = useState<any[] | null>(null);
  const [alerts, setAlerts] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Resolve Exception Modal
  const [resolveTarget, setResolveTarget] = useState<any | null>(null);
  const [resolveNotes, setResolveNotes] = useState('');

  const loadObservability = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get('/admin/observability/summary'),
      api.get('/admin/observability/services'),
      api.get('/admin/observability/errors?limit=25'),
      api.get('/admin/observability/alerts'),
    ])
      .then(([sumRes, svcRes, errRes, alRes]) => {
        setSummary(sumRes || {});
        setServices(listOf(svcRes, 'services', 'items'));
        setErrors(listOf(errRes, 'errors', 'items'));
        setAlerts(listOf(alRes, 'alerts', 'items'));
        setError(null);
      })
      .catch((err) => {
        setSummary(null);
        setServices(null);
        setErrors(null);
        setAlerts(null);
        setError(err);
        toast('error', err.message || 'Could not load observability metrics');
      })
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    loadObservability();
  }, [loadObservability]);

  const handleResolveException = (e: FormEvent) => {
    e.preventDefault();
    if (!resolveTarget) return;

    const errorId = resolveTarget.id || resolveTarget.error_id;

    api
      .post(`/admin/observability/errors/${encodeURIComponent(errorId)}/status`, {
        status: 'resolved',
        note: resolveNotes.trim() || 'Resolved by ops admin',
      })
      .then(() => {
        setErrors((prev) =>
          (prev || []).filter((item) => (item.id || item.error_code) !== (resolveTarget.id || resolveTarget.error_code))
        );
        toast('success', `Exception ${resolveTarget.error_code || 'trace'} marked resolved`);
        setResolveTarget(null);
        setResolveNotes('');
        loadObservability();
      })
      .catch((err: any) => {
        const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
        if (allowMock) {
          setErrors((prev) =>
            (prev || []).filter((item) => (item.id || item.error_code) !== (resolveTarget.id || resolveTarget.error_code))
          );
          toast('success', `Exception ${resolveTarget.error_code || 'trace'} marked resolved (mock mode)`);
          setResolveTarget(null);
          setResolveNotes('');
        } else {
          toast('error', err?.payload?.error || err?.message || 'Failed to resolve error exception');
        }
      });
  };

  return (
    <div>
      <PageHeader
        title="Service health"
        actions={
          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm d-flex align-items-center gap-1"
              onClick={loadObservability}
              disabled={loading}
            >
              <i className="ti ti-refresh" /> Refresh
            </button>
            <Link href="/admin/providers" className="btn btn-outline-secondary btn-sm">
              Providers
            </Link>
          </div>
        }
      />

      {/* Tabs */}
      <ul className="nav nav-tabs mb-4 border-bottom">
        <li className="nav-item">
          <button
            type="button"
            className={`nav-link fw-semibold px-3 py-2 border-0 border-bottom border-2 ${
              activeTab === 'overview' ? 'border-primary text-primary' : 'text-muted border-transparent'
            }`}
            onClick={() => setActiveTab('overview')}
          >
            Service status
          </button>
        </li>
        <li className="nav-item">
          <button
            type="button"
            className={`nav-link fw-semibold px-3 py-2 border-0 border-bottom border-2 ${
              activeTab === 'daemons_circuits' ? 'border-primary text-primary' : 'text-muted border-transparent'
            }`}
            onClick={() => setActiveTab('daemons_circuits')}
          >
            Circuit breakers
          </button>
        </li>
      </ul>

      {activeTab === 'daemons_circuits' ? (
        <SystemArchitectureTelemetryView />
      ) : (
        <>
          <dl className="desk-summary">
            <div><dt>Platform</dt><dd>{summary?.overall_status || summary?.platform_status || '—'}</dd></div>
            <div><dt>Services</dt><dd>{services?.length ?? '—'}</dd></div>
            <div><dt>Recent errors</dt><dd>{errors?.length ?? '—'}</dd></div>
            <div><dt>Alerts</dt><dd>{alerts?.length ?? '—'}</dd></div>
          </dl>

      <div className="row g-3 mb-4">
        <div className="col-xl-5">
          <Card title="Services" className="shadow-sm border-0 h-100">
            {error ? (
              <ErrorState error={error} />
            ) : (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0 fs-13">
                  <thead className="table-light fs-12 text-muted">
                    <tr>
                      <th>Service Name</th>
                      <th>Last Heartbeat</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!loading && !services?.length && <tr><td colSpan={3}>No service data</td></tr>}
                    {services?.map((s: any, i: number) => (
                      <tr key={i}>
                        <td className="fw-semibold text-dark">{s.service_name || s.name}</td>
                        <td className="text-muted fs-12">{s.last_seen ? fmtDate(s.last_seen, true) : '—'}</td>
                        <td>
                          <StatusPill status={s.status || 'unknown'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="col-xl-7">
          <Card title="Recent errors" className="shadow-sm border-0 h-100">
            <DataTable
              columns={['Service', 'Error Code', 'Message', 'Timestamp', 'Actions']}
              rows={loading ? null : errors || []}
              emptyTitle={error ? 'Errors unavailable' : 'No recent errors'}
              render={(e) => [
                <span key="s" className="fw-semibold text-dark fs-12">
                  {e.service_name || 'core_api'}
                </span>,
                <span key="c" className="badge bg-danger-subtle text-danger font-monospace">
                  {e.error_code || 'EXCEPTION'}
                </span>,
                <span key="m" className="fs-12 text-muted" style={{ maxWidth: 260 }}>
                  {e.message || e.error_message || 'Unhandled error'}
                </span>,
                <span key="t" className="text-muted fs-12">
                  {fmtDate(e.created_at || e.timestamp, true)}
                </span>,
                <div key="act" className="d-flex align-items-center gap-1">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-success py-1 px-2 fs-12"
                    onClick={() => {
                      setResolveTarget(e);
                      setResolveNotes('');
                    }}
                  >
                    Resolve
                  </button>
                </div>,
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  )}

      {/* Resolve Exception Modal */}
      {resolveTarget && (
        <Modal
          title={`Resolve Exception — ${resolveTarget.error_code || 'Trace'}`}
          open={Boolean(resolveTarget)}
          onClose={() => setResolveTarget(null)}
        >
          <form onSubmit={handleResolveException}>
            <div className="p-3 bg-light rounded-3 mb-3">
              <small className="text-muted d-block">Originating Service</small>
              <strong className="text-dark">{resolveTarget.service_name}</strong>
              <div className="text-danger font-monospace fs-12 mt-1">{resolveTarget.message}</div>
            </div>

            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold">Resolution Notes</label>
              <textarea
                className="form-control"
                rows={3}
                placeholder="Remediation steps taken (e.g. circuit breaker tripped, rate limit backoff adjusted)…"
                value={resolveNotes}
                onChange={(e) => setResolveNotes(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setResolveTarget(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-success btn-sm">
                Mark Resolved
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
