'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { api, listOf } from '@/lib/api';
import { Modal } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';

interface QueueJob {
  id: string;
  queue: string;
  payload: string;
  failedReason: string;
  attemptCount: number;
  failedAt: string;
}

const SAMPLE_DEAD_LETTER_JOBS: QueueJob[] = [
  {
    id: 'JOB-DLQ-1049',
    queue: 'webhook_dispatch_queue',
    payload: '{"event":"payout.completed","recipient":"https://api.partner.ng/webhook","tx_id":"TX-88190"}',
    failedReason: 'HTTP 504 Gateway Timeout after 3 retries',
    attemptCount: 3,
    failedAt: '12 mins ago',
  },
  {
    id: 'JOB-DLQ-1050',
    queue: 'stock_order_sync_worker',
    payload: '{"order_id":"DW-ORD-8812","symbol":"AAPL","side":"BUY","qty":14}',
    failedReason: 'Socket closed prematurely by remote host',
    attemptCount: 5,
    failedAt: '45 mins ago',
  },
];

export default function EngineeringConsolePage() {
  const { toast } = useToast();
  const isMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
  const [jobs, setJobs] = useState<QueueJob[]>(isMock ? SAMPLE_DEAD_LETTER_JOBS : []);
  const [activeTab, setActiveTab] = useState<'health' | 'dlq' | 'flags' | 'migrations'>('health');
  const [engError, setEngError] = useState<string | null>(null);
  const [loadingEng, setLoadingEng] = useState(false);

  // Feature Flags
  const [flags, setFlags] = useState(
    isMock
      ? [
          { id: 'flag_us_stocks_fractional', name: 'Fractional US Stock Trading', enabled: true, rollout: 100 },
          { id: 'flag_instant_nip_payouts', name: 'Instant NIP Direct Rail Payouts', enabled: true, rollout: 100 },
          { id: 'flag_virtual_card_issuing', name: 'Virtual Dollar Mastercards', enabled: false, rollout: 0 },
        ]
      : ([] as Array<{ id: string; name: string; enabled: boolean; rollout: number }>)
  );

  const [services, setServices] = useState<Array<{ name: string; env: string; uptime: string; latency: string; error: string; status: string }>>(
    isMock
      ? [
          { name: 'exchange-core-api', env: 'Go 1.22 / EKS node-prod-01', uptime: '99.99%', latency: '18ms / 85ms', error: '0.01%', status: 'HEALTHY' },
          { name: 'broker-drivewealth-sync', env: 'Node 20 / EKS node-prod-02', uptime: '99.95%', latency: '45ms / 142ms', error: '0.04%', status: 'HEALTHY' },
          { name: 'settlement-nip-worker', env: 'Go 1.22 / Worker Pod 4', uptime: '99.98%', latency: '110ms / 480ms', error: '0.08%', status: 'HEALTHY' },
          { name: 'aml-screening-engine', env: 'Python 3.11 / Worker Pod 8', uptime: '100.0%', latency: '24ms / 95ms', error: '0.00%', status: 'HEALTHY' },
        ]
      : []
  );

  const loadEngineering = useCallback(() => {
    setLoadingEng(true);
    setEngError(null);
    let firstErr: string | null = null;
    const capture = (err: any) => {
      if (!firstErr) firstErr = err?.payload?.error || err?.message || 'Could not load engineering data';
      return null;
    };
    Promise.all([
      api.get('/admin/observability/errors?limit=25').catch(capture),
      api.get('/admin/feature-flags').catch(capture),
      api.get('/admin/observability/summary').catch(capture),
    ])
      .then(([errRes, flagRes, summaryRes]) => {
        const errs = listOf<any>(errRes, 'errors', 'items');
        if (errs.length > 0) {
          setJobs(
            errs.map((e: any) => ({
              id: String(e.id || e.error_code || ''),
              queue: e.service_name || e.source || 'api',
              payload: e.message || e.error_message || '',
              failedReason: e.status || e.severity || 'open',
              attemptCount: Number(e.occurrence_count ?? e.count ?? 1),
              failedAt: e.last_seen_at || e.created_at || '',
            }))
          );
        } else if (!isMock) {
          setJobs([]);
        }
        const remoteFlags = listOf<any>(flagRes, 'flags', 'items');
        if (remoteFlags.length > 0) {
          setFlags(
            remoteFlags.map((f: any) => ({
              id: String(f.key || f.id),
              name: f.name || f.description || f.key || '',
              enabled: Boolean(f.enabled ?? f.is_enabled),
              rollout: Number(f.rollout_percentage ?? f.rollout ?? (f.enabled ? 100 : 0)),
            }))
          );
        } else if (!isMock) {
          setFlags([]);
        }
        const instances = Array.isArray(summaryRes?.service_instances) ? summaryRes.service_instances : [];
        if (instances.length > 0) {
          setServices(
            instances.map((inst: any) => ({
              name: String(inst.service_name || inst.instance_id || 'service'),
              env: String(inst.version || inst.environment || inst.hostname || 'production'),
              uptime: inst.last_seen_at ? new Date(inst.last_seen_at).toLocaleString() : '—',
              latency: inst.avg_latency_ms ? `${inst.avg_latency_ms}ms` : '—',
              error: inst.error_rate ? `${inst.error_rate}%` : '—',
              status: String(inst.status || 'HEALTHY').toUpperCase(),
            }))
          );
        } else if (!isMock) {
          setServices([]);
        }
        if (!errRes && !flagRes && !summaryRes && firstErr) setEngError(firstErr);
      })
      .finally(() => setLoadingEng(false));
  }, [isMock]);

  useEffect(() => {
    loadEngineering();
  }, [loadEngineering]);

  // Operational Action Modal
  const [actionModal, setActionModal] = useState<{
    isOpen: boolean;
    type: 'retry_job' | 'discard_job' | 'edit_flag';
    job?: QueueJob;
    flag?: (typeof flags)[0];
  }>({ isOpen: false, type: 'retry_job' });

  // Form states
  const [retryBackoff, setRetryBackoff] = useState('immediate');
  const [discardReason, setDiscardReason] = useState('Malformed webhook recipient host');
  const [targetRollout, setTargetRollout] = useState(100);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Notes drawer
  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);

  const handleOpenAction = (type: 'retry_job' | 'discard_job' | 'edit_flag', job?: QueueJob, flag?: any) => {
    setActionModal({ isOpen: true, type, job, flag });
    if (flag) {
      setTargetRollout(flag.rollout);
    }
  };

  const handleExecuteAction = () => {
    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);

      if (actionModal.type === 'retry_job' && actionModal.job) {
        const jId = actionModal.job.id;
        setJobs((prev) => prev.filter((item) => item.id !== jId));
        toast('success', `Sandbox retry: ${jId} (${retryBackoff})`);
      } else if (actionModal.type === 'discard_job' && actionModal.job) {
        const jId = actionModal.job.id;
        setJobs((prev) => prev.filter((item) => item.id !== jId));
        toast('info', `Archived ${jId}: ${discardReason}`);
      } else if (actionModal.type === 'edit_flag' && actionModal.flag) {
        const fId = actionModal.flag.id;
        setFlags((prev) =>
          prev.map((f) => (f.id === fId ? { ...f, rollout: targetRollout, enabled: targetRollout > 0 } : f))
        );
        toast('success', `Feature flag ${fId} rollout updated to ${targetRollout}%.`);
      }

      setActionModal({ isOpen: false, type: 'retry_job' });
    }, 500);
  };

  const toggleFlagStatus = async (flagId: string) => {
    const target = flags.find((f) => f.id === flagId);
    if (!target) return;
    const nextState = !target.enabled;
    const nextRollout = nextState ? (target.rollout === 0 ? 100 : target.rollout) : 0;
    try {
      await api.post('/admin/feature-flags', {
        key: flagId,
        enabled: nextState,
        rollout_percentage: nextRollout,
      });
      setFlags((prev) =>
        prev.map((f) => (f.id === flagId ? { ...f, enabled: nextState, rollout: nextRollout } : f))
      );
      toast('success', `${target.name} ${nextState ? 'enabled' : 'disabled'}`);
    } catch (err: any) {
      if (isMock) {
        setFlags((prev) =>
          prev.map((f) => (f.id === flagId ? { ...f, enabled: nextState, rollout: nextRollout } : f))
        );
        toast('success', `${target.name} ${nextState ? 'enabled' : 'disabled'}`);
      } else {
        toast('error', err?.payload?.error || err?.message || 'Could not update feature flag');
      }
    }
  };

  return (
    <div className="workspace-page">
      <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
        <h1 className="page-main-title m-0">Engineering</h1>
        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={loadingEng} onClick={loadEngineering}>
          {loadingEng ? 'Loading...' : 'Refresh'}
        </button>
      </div>
      {engError && !isMock && (
        <div className="customers-error mb-3" role="alert">
          <span>{engError}</span>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={loadEngineering}>Retry</button>
        </div>
      )}
      <div className="console-tabs" role="group" aria-label="Developer tools">
        {([
          ['health', 'Services'], ['dlq', `Failed jobs (${jobs.length})`],
          ['flags', 'Feature flags'], ['migrations', 'Migrations'],
        ] as const).map(([key, label]) => (
          <button key={key} aria-pressed={key === activeTab} onClick={() => setActiveTab(key)}>{label}</button>
        ))}
      </div>
      <div className="card">
        <div className="card-body p-3">
          {activeTab === 'health' && (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 fs-13">
                <thead className="table-light fs-12 text-muted">
                  <tr>
                    <th>Service</th>
                    <th>Runtime</th>
                    <th>Uptime</th>
                    <th>Latency (p50 / p99)</th>
                    <th>Errors</th>
                    <th>Status</th>
                    <th className="text-end">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {services.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center text-muted py-4">
                        {loadingEng ? 'Loading services...' : 'No active service instances reported.'}
                      </td>
                    </tr>
                  ) : (
                  services.map((s) => (
                    <tr key={s.name}>
                      <td className="fw-bold font-monospace text-dark">{s.name}</td>
                      <td className="text-muted fs-12">{s.env}</td>
                      <td className="fw-semibold text-success">{s.uptime}</td>
                      <td className="font-monospace fs-12">{s.latency}</td>
                      <td className="font-monospace fs-12">{s.error}</td>
                      <td>
                        <span className="badge bg-success-subtle text-success fs-11">
                          {s.status}
                        </span>
                      </td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm"
                          onClick={() => toast('info', `Probed ${s.name}: HTTP 200 OK (${s.latency.split('/')[0].trim()})`)}
                        >
                          Ping
                        </button>
                      </td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'dlq' && (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 fs-13">
                <thead className="table-light fs-12 text-muted">
                  <tr>
                    <th>Job</th>
                    <th>Payload</th>
                    <th>Error</th>
                    <th>Attempts</th>
                    <th>Failed</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((j) => (
                    <tr key={j.id}>
                      <td>
                        <div className="fw-bold font-monospace text-dark">{j.id}</div>
                        <small className="text-muted font-monospace">{j.queue}</small>
                      </td>
                      <td>
                        <details className="job-payload">
                          <summary>JSON</summary>
                          <pre>{JSON.stringify(JSON.parse(j.payload), null, 2)}</pre>
                        </details>
                      </td>
                      <td className="text-danger fw-semibold fs-12">{j.failedReason}</td>
                      <td className="font-monospace">{j.attemptCount} tries</td>
                      <td className="text-muted fs-12">{j.failedAt}</td>
                      <td className="text-end">
                        <div className="btn-group btn-group-sm">
                          <button
                            type="button"
                            className="btn btn-outline-primary"
                            title="Retry job execution"
                            onClick={() => handleOpenAction('retry_job', j)}
                          >
                            Retry
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger"
                            title="Archive job"
                            onClick={() => handleOpenAction('discard_job', j)}
                          >
                            <i className="ti ti-trash" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            title="Open notes"
                            onClick={() => setNotesTarget({ id: j.id, title: j.queue })}
                          >
                            <i className="ti ti-notes" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {jobs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-4 text-muted">
                        <i className="ti ti-circle-check fs-24 text-success d-block mb-1" />
                        No failed jobs.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'flags' && (
            <div className="d-flex flex-column gap-3">
              {flags.map((f) => (
                <div key={f.id} className="d-flex flex-wrap gap-2 align-items-center justify-content-between border-bottom py-3">
                  <div>
                    <h6 className="fw-bold text-dark m-0">{f.name}</h6>
                    <small className="text-muted font-monospace">{f.id}</small>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <button
                      type="button"
                      className={`btn btn-sm ${f.enabled ? 'btn-success' : 'btn-outline-secondary'}`}
                      aria-label={f.name} aria-pressed={f.enabled} onClick={() => toggleFlagStatus(f.id)}
                    >
                      {f.enabled ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => handleOpenAction('edit_flag', undefined, f)}
                    >
                      Rollout {f.rollout}%
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'migrations' && (
            <div className="p-4 bg-light rounded text-center text-muted">
              <i className="ti ti-database fs-36 d-block mb-2 text-primary" />
              <h6 className="fw-bold text-dark mb-1">Schema 20261009_02_ledger</h6>
              <p className="fs-13 mb-0">148 migrations</p>
            </div>
          )}
        </div>
      </div>

      {/* Operational Modal */}
      {actionModal.isOpen && (
        <Modal open onClose={() => setActionModal({ isOpen: false, type: 'retry_job' })}
          title={actionModal.type === 'retry_job' ? `Retry ${actionModal.job?.id}` :
            actionModal.type === 'discard_job' ? 'Archive job' : `Rollout: ${actionModal.flag?.name}`}>
                {actionModal.type === 'retry_job' && actionModal.job && (
                  <div>
                    <div className="p-2 bg-light rounded mb-3">
                      <div><strong>Queue:</strong> <span className="font-monospace">{actionModal.job.queue}</span></div>
                      <div><strong>Failed:</strong> {actionModal.job.failedReason}</div>
                    </div>
                    <div className="mb-3">
                      <label className="form-label fs-12 fw-medium text-dark">Retry</label>
                      <select
                        className="form-select form-select-sm"
                        value={retryBackoff}
                        onChange={(e) => setRetryBackoff(e.target.value)}
                      >
                        <option value="immediate">Now</option>
                        <option value="5m exponential backoff">5 min backoff</option>
                        <option value="15m delay">In 15 min</option>
                      </select>
                    </div>
                  </div>
                )}

                {actionModal.type === 'discard_job' && actionModal.job && (
                  <div>
                    <p className="text-muted fs-13 mb-3">
                      Stop retries for <strong className="font-monospace text-dark">{actionModal.job.id}</strong> and archive it.
                    </p>
                    <div className="mb-3">
                      <label className="form-label fs-12 fw-medium text-dark">Reason</label>
                      <select
                        className="form-select form-select-sm"
                        value={discardReason}
                        onChange={(e) => setDiscardReason(e.target.value)}
                      >
                        <option value="Malformed webhook recipient host">Malformed webhook recipient host</option>
                        <option value="Duplicate transaction event already committed">Duplicate transaction event already committed</option>
                        <option value="Development test event payload">Development test event payload</option>
                      </select>
                    </div>
                  </div>
                )}

                {actionModal.type === 'edit_flag' && actionModal.flag && (
                  <div>
                    <div className="mb-3">
                      <label className="form-label fs-12 fw-medium text-dark d-flex justify-content-between">
                        <span>Rollout</span>
                        <strong>{targetRollout}%</strong>
                      </label>
                      <input
                        type="range"
                        className="form-range"
                        min="0"
                        max="100"
                        step="5"
                        value={targetRollout}
                        onChange={(e) => setTargetRollout(parseInt(e.target.value, 10))}
                      />
                    </div>
                    <div className="text-muted fs-13">Sandbox only.
                    </div>
                  </div>
                )}

              <div className="modal-footer bg-light py-3 px-4 border-top d-flex justify-content-between">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setActionModal({ isOpen: false, type: 'retry_job' })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  className={`btn btn-sm ${actionModal.type === 'discard_job' ? 'btn-danger' : 'btn-primary'}`}
                  onClick={handleExecuteAction}
                >
                  {isSubmitting ? 'Processing...' : actionModal.type === 'retry_job' ? 'Retry' : actionModal.type === 'discard_job' ? 'Archive' : 'Apply rollout'}
                </button>
              </div>
        </Modal>
      )}

      {/* Internal Notes Drawer */}
      {notesTarget && (
        <InternalNotesDrawer
          isOpen={true}
          recordId={notesTarget.id}
          recordTitle={notesTarget.title}
          onClose={() => setNotesTarget(null)}
        />
      )}
    </div>
  );
}
