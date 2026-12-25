'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Card, DataTable, EmptyState, ErrorState, Modal, Skeleton } from '@/components/ui';
import { useToast } from '@/components/Toast';

export type PayoutRoutingMode = 'direct_settlement' | 'prefunded_float';

export interface PayoutRoutingSetting {
  id: string;
  currency_code: string;
  country_iso2: string;
  destination_type: 'bank_account' | 'mobile_money' | string;
  mode: PayoutRoutingMode;
  direct_provider_name: string;
  float_provider_name: string;
  active_payout_provider: string;
  fallback_payout_provider?: string;
  reason?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface PayoutRoutingAuditEntry {
  id: number;
  currency_code: string;
  country_iso2: string;
  destination_type: string;
  previous_mode?: string;
  new_mode: PayoutRoutingMode;
  direct_provider_name: string;
  float_provider_name: string;
  reason?: string;
  changed_by?: string;
  changed_at: string;
}

function modeLabel(mode?: string): string {
  if (mode === 'prefunded_float') return 'Option B — Prefunded Float';
  if (mode === 'direct_settlement') return 'Option A — Direct Settlement';
  return mode || 'Initial';
}

function modeBadge(mode?: string) {
  const isFloat = mode === 'prefunded_float';
  return (
    <span
      className={`badge px-2 py-1 fs-12 fw-medium rounded-pill ${
        isFloat ? 'bg-primary-subtle text-primary' : 'bg-success-subtle text-success'
      }`}
    >
      {modeLabel(mode)}
    </span>
  );
}

export function PayoutRoutingPanel() {
  const { toast } = useToast();

  const [settings, setSettings] = useState<PayoutRoutingSetting[] | null>(null);
  const [history, setHistory] = useState<PayoutRoutingAuditEntry[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [isNewRail, setIsNewRail] = useState(false);
  const [currencyCode, setCurrencyCode] = useState('NGN');
  const [countryIso2, setCountryIso2] = useState('NG');
  const [destinationType, setDestinationType] = useState<'bank_account' | 'mobile_money'>('bank_account');
  const [mode, setMode] = useState<PayoutRoutingMode>('direct_settlement');
  const [directProvider, setDirectProvider] = useState('quidax');
  const [floatProvider, setFloatProvider] = useState('eversend');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(
    (quiet?: boolean) => {
      if (!quiet) setRefreshing(true);
      Promise.all([
        api.get('/admin/corridors/payout-routing'),
        api.get('/admin/corridors/payout-routing/history?limit=25').catch(() => ({ history: [] })),
      ])
        .then(([settingsRes, historyRes]) => {
          setSettings(listOf<PayoutRoutingSetting>(settingsRes, 'settings', 'items'));
          setHistory(listOf<PayoutRoutingAuditEntry>(historyRes, 'history', 'items'));
          setLoadError(null);
        })
        .catch((err) => {
          setSettings([]);
          setHistory([]);
          setLoadError(err);
          if (!quiet) {
            toast('error', err?.payload?.error || err?.message || 'Failed to load payout routing settings');
          }
        })
        .finally(() => setRefreshing(false));
    },
    [toast]
  );

  useEffect(() => {
    loadAll(true);
  }, [loadAll]);

  function openEditModal(item: PayoutRoutingSetting, targetMode?: PayoutRoutingMode) {
    setIsNewRail(false);
    setCurrencyCode(item.currency_code);
    setCountryIso2(item.country_iso2);
    setDestinationType(item.destination_type === 'mobile_money' ? 'mobile_money' : 'bank_account');
    setMode(targetMode || item.mode);
    setDirectProvider(item.direct_provider_name);
    setFloatProvider(item.float_provider_name);
    setReason('');
    setModalOpen(true);
  }

  function openCreateModal() {
    setIsNewRail(true);
    setCurrencyCode('');
    setCountryIso2('');
    setDestinationType('bank_account');
    setMode('direct_settlement');
    setDirectProvider('quidax');
    setFloatProvider('eversend');
    setReason('');
    setModalOpen(true);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cur = currencyCode.trim().toUpperCase();
    const cty = countryIso2.trim().toUpperCase();
    const direct = directProvider.trim().toLowerCase();
    const flt = floatProvider.trim().toLowerCase();
    const why = reason.trim();

    if (cur.length !== 3 || cty.length !== 2) {
      toast('error', 'Enter a valid 3-letter currency code and 2-letter country ISO code.');
      return;
    }
    if (!direct || !flt || direct === flt) {
      toast('error', 'Direct and float providers are required and must be different.');
      return;
    }
    if (!why) {
      toast('error', 'Please enter an audit rationale for this routing change.');
      return;
    }

    setSaving(true);
    api
      .put('/admin/corridors/payout-routing', {
        currency_code: cur,
        country_iso2: cty,
        destination_type: destinationType,
        mode,
        direct_provider_name: direct,
        float_provider_name: flt,
        reason: why,
      })
      .then((res: any) => {
        const active = res?.active_payout_provider || (mode === 'prefunded_float' ? flt : direct);
        toast('success', `${cur} (${cty}) switched to ${modeLabel(mode)} — active rail: ${active}`);
        setModalOpen(false);
        setReason('');
        loadAll(true);
      })
      .catch((err: any) => {
        toast('error', err?.payload?.error || err?.message || 'Failed to update payout routing');
      })
      .finally(() => setSaving(false));
  }

  if (loadError) {
    return (
      <Card
        title="Direct-Corridor Payout Routing"
        className="shadow-sm border-0"
        actions={
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            disabled={refreshing}
            onClick={() => loadAll(false)}
          >
            <i className="ti ti-refresh me-1" /> {refreshing ? 'Retrying…' : 'Retry'}
          </button>
        }
      >
        <ErrorState error={loadError} />
      </Card>
    );
  }

  return (
    <div className="d-flex flex-column gap-4">
      <Card
        title="Direct-Corridor Payout Routing (Option A vs Option B)"
        subtitle="Switch how direct crypto-to-fiat corridors settle payouts without editing env vars or restarting services. Via-USD corridors and Fiat-to-Fiat conversions remain unchanged."
        className="shadow-sm border-0"
        actions={
          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              disabled={refreshing}
              onClick={() => loadAll(false)}
            >
              <i className="ti ti-refresh me-1" /> {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              <i className="ti ti-plus me-1" /> Add Currency Rail
            </button>
          </div>
        }
      >
        {settings === null ? (
          <div className="row g-3">
            <div className="col-md-6">
              <Skeleton width="100%" />
            </div>
            <div className="col-md-6">
              <Skeleton width="100%" />
            </div>
          </div>
        ) : settings.length === 0 ? (
          <EmptyState
            icon="ti-arrows-split-2"
            title="No payout routing rules configured"
            hint="Add a currency rail (such as NGN/NG or USD/US) to toggle between Option A and Option B."
          />
        ) : (
          <div className="row g-3">
            {settings.map((item) => {
              const isFloat = item.mode === 'prefunded_float';
              const nextMode: PayoutRoutingMode = isFloat ? 'direct_settlement' : 'prefunded_float';
              return (
                <div className="col-lg-6" key={item.id || `${item.currency_code}-${item.country_iso2}-${item.destination_type}`}>
                  <div className="border rounded-3 p-3 bg-white h-100 d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex align-items-start justify-content-between gap-2 mb-3">
                        <div>
                          <div className="fs-16 fw-bold text-dark">
                            {item.currency_code} ({item.country_iso2})
                          </div>
                          <span className="fs-12 text-muted text-capitalize">
                            {String(item.destination_type).replace(/_/g, ' ')}
                          </span>
                        </div>
                        {modeBadge(item.mode)}
                      </div>

                      <div className="row g-2 mb-3 fs-13">
                        <div className="col-sm-6">
                          <span className="text-muted fs-12 d-block">Active Primary Rail</span>
                          <span className="fw-semibold text-dark text-capitalize">{item.active_payout_provider}</span>
                        </div>
                        <div className="col-sm-6">
                          <span className="text-muted fs-12 d-block">Automatic Fallback</span>
                          <span className="fw-semibold text-dark text-capitalize">
                            {item.fallback_payout_provider || 'None (direct settlement)'}
                          </span>
                        </div>
                        <div className="col-sm-6">
                          <span className="text-muted fs-12 d-block">Direct Custodian</span>
                          <span className="font-monospace fs-12">{item.direct_provider_name}</span>
                        </div>
                        <div className="col-sm-6">
                          <span className="text-muted fs-12 d-block">Prefunded Float Rail</span>
                          <span className="font-monospace fs-12">{item.float_provider_name}</span>
                        </div>
                      </div>

                      {item.reason ? (
                        <div className="bg-light rounded-2 px-3 py-2 fs-12 text-muted mb-3">
                          <strong className="text-dark">Last reason:</strong> {item.reason}
                        </div>
                      ) : null}
                    </div>

                    <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap pt-2 border-top">
                      <span className="fs-12 text-muted">Updated {fmtDate(item.updated_at, true)}</span>
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          onClick={() => openEditModal(item)}
                        >
                          Configure Providers
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${isFloat ? 'btn-outline-success' : 'btn-primary'}`}
                          onClick={() => openEditModal(item, nextMode)}
                        >
                          Switch to {isFloat ? 'Option A' : 'Option B'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Payout Routing Change History" className="shadow-sm border-0" bodyClassName="p-0">
        <DataTable
          columns={['Rail', 'Transition', 'Providers (Direct / Float)', 'Rationale', 'Timestamp']}
          rows={history}
          render={(entry: PayoutRoutingAuditEntry) => [
            <strong key="r" className="text-dark">
              {entry.currency_code} ({entry.country_iso2})
              <div className="fs-12 fw-normal text-muted text-capitalize">
                {String(entry.destination_type).replace(/_/g, ' ')}
              </div>
            </strong>,
            <div key="t" className="d-flex align-items-center gap-1 flex-wrap">
              <span className="fs-12 text-muted">{entry.previous_mode ? modeLabel(entry.previous_mode) : 'Initial'}</span>
              <span className="text-muted">→</span>
              {modeBadge(entry.new_mode)}
            </div>,
            <span key="p" className="font-monospace fs-12">
              {entry.direct_provider_name} / {entry.float_provider_name}
            </span>,
            <span key="why" className="fs-12 text-muted">{entry.reason || '—'}</span>,
            <span key="ts" className="fs-12 text-muted">{fmtDate(entry.changed_at, true)}</span>,
          ]}
        />
      </Card>

      {modalOpen && (
        <Modal
          title={
            isNewRail
              ? 'Add Direct-Corridor Payout Routing Rule'
              : `Configure Payout Routing — ${currencyCode} (${countryIso2})`
          }
          open={modalOpen}
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSubmit}>
            {isNewRail && (
              <div className="row g-2 mb-3">
                <div className="col-md-4">
                  <label className="form-label fs-13 fw-semibold">Currency (ISO-3)</label>
                  <input
                    type="text"
                    className="form-control text-uppercase"
                    placeholder="NGN"
                    maxLength={3}
                    value={currencyCode}
                    onChange={(e) => setCurrencyCode(e.target.value)}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label fs-13 fw-semibold">Country (ISO-2)</label>
                  <input
                    type="text"
                    className="form-control text-uppercase"
                    placeholder="NG"
                    maxLength={2}
                    value={countryIso2}
                    onChange={(e) => setCountryIso2(e.target.value)}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label fs-13 fw-semibold">Destination Type</label>
                  <select
                    className="form-select"
                    value={destinationType}
                    onChange={(e) =>
                      setDestinationType(e.target.value === 'mobile_money' ? 'mobile_money' : 'bank_account')
                    }
                  >
                    <option value="bank_account">Bank Account</option>
                    <option value="mobile_money">Mobile Money</option>
                  </select>
                </div>
              </div>
            )}

            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold">Routing Mode</label>
              <div className="d-flex flex-column gap-2">
                <label
                  className={`border rounded-3 p-3 cursor-pointer ${
                    mode === 'direct_settlement' ? 'border-success bg-success-subtle' : 'bg-white'
                  }`}
                >
                  <div className="d-flex align-items-start gap-2">
                    <input
                      type="radio"
                      className="form-check-input mt-1"
                      name="routing_mode"
                      checked={mode === 'direct_settlement'}
                      onChange={() => setMode('direct_settlement')}
                    />
                    <div>
                      <div className="fw-semibold text-dark fs-13">Option A — Direct Settlement (direct_settlement)</div>
                      <div className="fs-12 text-muted">
                        Zero float splitting. The custodian settles crypto and pays out directly from liquidation
                        proceeds.
                      </div>
                    </div>
                  </div>
                </label>

                <label
                  className={`border rounded-3 p-3 cursor-pointer ${
                    mode === 'prefunded_float' ? 'border-primary bg-primary-subtle' : 'bg-white'
                  }`}
                >
                  <div className="d-flex align-items-start gap-2">
                    <input
                      type="radio"
                      className="form-check-input mt-1"
                      name="routing_mode"
                      checked={mode === 'prefunded_float'}
                      onChange={() => setMode('prefunded_float')}
                    />
                    <div>
                      <div className="fw-semibold text-dark fs-13">Option B — Prefunded Float (prefunded_float)</div>
                      <div className="fs-12 text-muted">
                        Fastest customer payout. Prefunded fast payout rail pays out first (priority 10) with custodian
                        automatic fallback (priority 20).
                      </div>
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {mode === 'prefunded_float' && (
              <div className="alert alert-warning py-2 px-3 fs-12 mb-3">
                <strong>Treasury check:</strong> Confirm sufficient {currencyCode || 'fiat'} working float is funded in{' '}
                <span className="font-monospace">{floatProvider || 'the float provider'}</span> before enabling Option
                B. Rebalance proceeds from <span className="font-monospace">{directProvider || 'the custodian'}</span>{' '}
                periodically.
              </div>
            )}

            <div className="row g-2 mb-3">
              <div className="col-md-6">
                <label className="form-label fs-13 fw-semibold">Direct Custodian Provider</label>
                <input
                  type="text"
                  className="form-control font-monospace"
                  value={directProvider}
                  onChange={(e) => setDirectProvider(e.target.value)}
                  required
                />
              </div>
              <div className="col-md-6">
                <label className="form-label fs-13 fw-semibold">Prefunded Float Provider</label>
                <input
                  type="text"
                  className="form-control font-monospace"
                  value={floatProvider}
                  onChange={(e) => setFloatProvider(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold">Audit Rationale</label>
              <textarea
                className="form-control"
                rows={3}
                placeholder="e.g. Eversend NGN float funded for faster payouts, or conserving working capital on Option A…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? 'Saving…' : 'Save Routing Change'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
