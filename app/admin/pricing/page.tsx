'use client';

import { useCallback, useEffect, useMemo, useState, FormEvent } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Card, DataTable, ErrorState, Modal, MoreActions, PageHeader, StatusPill } from '@/components/ui';
import { useToast } from '@/components/Toast';

interface ExchangeRateItem {
  pair_key: string;
  from_currency: string;
  to_currency: string;
  market_rate: string | number;
  override_rate?: string | number | null;
  override_enabled: boolean;
  effective_rate: string | number;
  fx_spread_bps: number;
  customer_rate: string | number;
  max_deviation_pct: string | number;
  source: string;
  reason?: string;
  updated_at?: string | null;
}

function fmtRate(value: string | number | null | undefined): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (num >= 100) return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  if (num >= 1) return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  return num.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 8 });
}

export default function AdminPricingPage() {
  const { toast } = useToast();

  const [rates, setRates] = useState<ExchangeRateItem[]>([]);
  const [rateSearch, setRateSearch] = useState('');
  const [corridors, setCorridors] = useState<any[] | null>(null);
  const [drafts, setDrafts] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Update Exchange Rate Modal
  const [editOpen, setEditOpen] = useState(false);
  const [isNewPair, setIsNewPair] = useState(false);
  const [editFrom, setEditFrom] = useState('USD');
  const [editTo, setEditTo] = useState('NGN');
  const [editMarketRate, setEditMarketRate] = useState<number>(0);
  const [editOverrideEnabled, setEditOverrideEnabled] = useState(false);
  const [editOverrideRate, setEditOverrideRate] = useState('');
  const [editSpreadBps, setEditSpreadBps] = useState('50');
  const [editMaxDev, setEditMaxDev] = useState('2.50');
  const [editReason, setEditReason] = useState('');
  const [savingRate, setSavingRate] = useState(false);
  const [resettingKey, setResettingKey] = useState<string | null>(null);

  // New Draft Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [configType, setConfigType] = useState('price_sanity_bounds');
  const [assetId, setAssetId] = useState('USDT');
  const [maxDeviation, setMaxDeviation] = useState('2.5');
  const [version, setVersion] = useState('2026-v2');
  const [submitting, setSubmitting] = useState(false);

  // Promotion Request Modal
  const [promoteDraft, setPromoteDraft] = useState<any | null>(null);
  const [promotionReason, setPromotionReason] = useState('');
  const [promoting, setPromoting] = useState(false);

  // Corridor Adjust Modal
  const [adjustCorridor, setAdjustCorridor] = useState<any | null>(null);
  const [corridorDeviation, setCorridorDeviation] = useState('2.50');
  const [savingBounds, setSavingBounds] = useState(false);

  const loadData = useCallback(() => {
    setLoading(true);
    let firstErr: unknown = null;
    const capture = (err: unknown) => {
      if (!firstErr) firstErr = err;
      return null;
    };
    Promise.all([
      api.get('/admin/rates').catch(capture),
      api.get('/admin/corridors/dashboard').catch(capture),
      api.get('/admin/config/price_sanity_bounds').catch(capture),
      api.get('/admin/config/fee_schedules').catch(capture),
    ])
      .then(([ratesRes, corridorRes, sanityRes, feeRes]) => {
        const rList = Array.isArray(ratesRes?.rates) ? ratesRes.rates : [];
        setRates(rList);

        const cList = corridorRes?.corridors || corridorRes?.items || [];
        setCorridors(cList);

        const sanityDrafts = sanityRes?.items || [];
        const feeDrafts = feeRes?.items || [];
        setDrafts([...sanityDrafts, ...feeDrafts]);
        if (!ratesRes && !corridorRes && !sanityRes && !feeRes && firstErr) {
          setError(firstErr);
          const msg = (firstErr as any)?.payload?.error || (firstErr as any)?.message || 'Could not load pricing desk';
          toast('error', msg);
        } else {
          setError(null);
        }
      })
      .catch((err) => {
        setError(err);
        toast('error', err.message || 'Could not load pricing desk');
      })
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredRates = useMemo(() => {
    const q = rateSearch.trim().toLowerCase();
    if (!q) return rates;
    return rates.filter(
      (r) =>
        r.pair_key.toLowerCase().includes(q) ||
        r.from_currency.toLowerCase().includes(q) ||
        r.to_currency.toLowerCase().includes(q)
    );
  }, [rates, rateSearch]);

  const activeOverridesCount = useMemo(
    () => rates.filter((r) => r.override_enabled).length,
    [rates]
  );

  function openEditModal(item: ExchangeRateItem) {
    setIsNewPair(false);
    setEditFrom(item.from_currency);
    setEditTo(item.to_currency);
    setEditMarketRate(Number(item.market_rate) || 0);
    setEditOverrideEnabled(Boolean(item.override_enabled));
    setEditOverrideRate(
      item.override_rate != null && item.override_rate !== ''
        ? String(item.override_rate)
        : String(item.effective_rate || item.market_rate || '')
    );
    setEditSpreadBps(String(item.fx_spread_bps ?? 50));
    setEditMaxDev(String(Number(item.max_deviation_pct ?? 2.5)));
    setEditReason('');
    setEditOpen(true);
  }

  function openNewPairModal() {
    setIsNewPair(true);
    setEditFrom('USD');
    setEditTo('GHS');
    setEditMarketRate(0);
    setEditOverrideEnabled(true);
    setEditOverrideRate('');
    setEditSpreadBps('50');
    setEditMaxDev('2.5');
    setEditReason('');
    setEditOpen(true);
  }

  async function submitRateUpdate(e: FormEvent) {
    e.preventDefault();
    const from = editFrom.trim().toUpperCase();
    const to = editTo.trim().toUpperCase();
    if (!from || !to || from === to) {
      toast('error', 'Enter two different currency codes.');
      return;
    }
    const spreadNum = parseInt(editSpreadBps, 10);
    if (!Number.isFinite(spreadNum) || spreadNum < 0 || spreadNum > 2000) {
      toast('error', 'FX spread must be between 0 and 2000 bps.');
      return;
    }
    const devNum = parseFloat(editMaxDev);
    if (!Number.isFinite(devNum) || devNum <= 0 || devNum > 50) {
      toast('error', 'Max deviation must be between 0.01% and 50%.');
      return;
    }
    const ovNum = editOverrideRate.trim() ? parseFloat(editOverrideRate) : null;
    if (editOverrideEnabled && (!ovNum || !Number.isFinite(ovNum) || ovNum <= 0)) {
      toast('error', 'Enter a positive manual rate when override is enabled.');
      return;
    }

    setSavingRate(true);
    try {
      await api.put(`/admin/rates/${encodeURIComponent(from)}/${encodeURIComponent(to)}`, {
        override_enabled: editOverrideEnabled,
        override_rate: ovNum && ovNum > 0 ? String(ovNum) : null,
        fx_spread_bps: spreadNum,
        max_deviation_pct: String(devNum),
        reason: editReason.trim() || 'Updated from Exchange rates desk',
      });
      toast(
        'success',
        editOverrideEnabled
          ? `${from}/${to} updated to ${fmtRate(ovNum)} (${spreadNum} bps spread)`
          : `${from}/${to} spread & bounds updated (${spreadNum} bps spread)`
      );
      setEditOpen(false);
      loadData();
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || `Could not update ${from}/${to}`);
    } finally {
      setSavingRate(false);
    }
  }

  async function handleResetOverride(item: ExchangeRateItem) {
    setResettingKey(item.pair_key);
    try {
      await api.request(`/admin/rates/${encodeURIComponent(item.from_currency)}/${encodeURIComponent(item.to_currency)}`, {
        method: 'DELETE',
        body: { reason: 'Reverted to live market rate' },
      });
      toast('success', `${item.pair_key} reverted to live market rate`);
      loadData();
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || `Could not reset ${item.pair_key}`);
    } finally {
      setResettingKey(null);
    }
  }

  function submitDraft(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);

    const payload: Record<string, any> = {
      asset_id: assetId.trim().toUpperCase(),
      max_deviation_pct_from_reference: parseFloat(maxDeviation) || 2.5,
    };

    api
      .post(`/admin/config/${configType}/draft`, {
        scope_key: `asset=${assetId.trim().toUpperCase()}`,
        version: version.trim(),
        payload,
      })
      .then(() => {
        toast('success', 'Config draft staged successfully');
        setModalOpen(false);
        loadData();
      })
      .catch((err: any) => {
        toast('error', err.message || 'Could not create config draft');
      })
      .finally(() => setSubmitting(false));
  }

  function submitPromotion(e: FormEvent) {
    e.preventDefault();
    if (!promoteDraft || !promotionReason.trim()) return;
    setPromoting(true);

    api
      .post(`/admin/config/${promoteDraft.config_type || 'price_sanity_bounds'}/${promoteDraft.id}/promote`, {
        reason: promotionReason.trim(),
      })
      .then(() => {
        toast('success', 'Config promoted to live pricing engine');
        setPromoteDraft(null);
        setPromotionReason('');
        loadData();
      })
      .catch((err: any) => {
        toast('error', err.message || 'Promotion request failed');
      })
      .finally(() => setPromoting(false));
  }

  const handleToggleCorridorState = (c: any) => {
    const isPaused = c.status === 'paused' || c.is_active === false;
    const nextState = isPaused ? 'active' : 'paused';
    const corridorId = c.code || c.corridor_id;

    api
      .patch(`/admin/market-controls/corridors/${encodeURIComponent(corridorId)}`, {
        is_active: nextState === 'active',
      })
      .then(() => {
        setCorridors((prev) =>
          (prev || []).map((item) =>
            item.code === c.code || item.corridor_id === c.corridor_id
              ? { ...item, status: nextState, is_active: nextState === 'active' }
              : item
          )
        );
        toast(
          nextState === 'paused' ? 'warning' : 'success',
          `Corridor ${corridorId} ${nextState === 'paused' ? 'paused for volatility protection' : 'resumed'}`
        );
      })
      .catch((err: any) => {
        toast('error', err?.payload?.error || err?.message || 'Failed to toggle corridor status');
      });
  };

  async function handleSaveCorridorAdjust(e: FormEvent) {
    e.preventDefault();
    if (!adjustCorridor) return;
    const from = String(adjustCorridor.source_asset || adjustCorridor.source_currency || '').toUpperCase();
    const to = String(adjustCorridor.destination_asset || adjustCorridor.target_currency || '').toUpperCase();
    if (!from || !to) {
      toast('error', 'Corridor currency pair is missing.');
      return;
    }
    const devNum = parseFloat(corridorDeviation);
    if (!Number.isFinite(devNum) || devNum <= 0 || devNum > 50) {
      toast('error', 'Max deviation must be between 0.01% and 50%.');
      return;
    }
    const existing = rates.find((r) => r.pair_key === `${from}/${to}`);
    setSavingBounds(true);
    try {
      await api.put(`/admin/rates/${encodeURIComponent(from)}/${encodeURIComponent(to)}`, {
        override_enabled: existing?.override_enabled ?? false,
        override_rate: existing?.override_rate ?? null,
        fx_spread_bps: existing?.fx_spread_bps ?? 50,
        max_deviation_pct: String(devNum),
        reason: `Corridor volatility bound updated to ±${devNum}%`,
      });
      toast('success', `Sanity threshold for ${adjustCorridor.code || `${from}/${to}`} saved at ±${devNum}%`);
      setAdjustCorridor(null);
      loadData();
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to update volatility bound');
    } finally {
      setSavingBounds(false);
    }
  }

  // Live preview inside Update Exchange Rate modal
  const previewEffective = editOverrideEnabled && Number(editOverrideRate) > 0
    ? Number(editOverrideRate)
    : editMarketRate;
  const previewSpreadBps = Number(editSpreadBps) || 0;
  const previewCustomer = previewEffective > 0 ? previewEffective * (1 - previewSpreadBps / 10000) : 0;
  const previewDiffPct =
    editOverrideEnabled && editMarketRate > 0 && Number(editOverrideRate) > 0
      ? ((Number(editOverrideRate) - editMarketRate) / editMarketRate) * 100
      : null;

  return (
    <div>
      <PageHeader
        title="Exchange rates"
        actions={
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={openNewPairModal}>
              Add / update pair
            </button>
            <MoreActions>
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setModalOpen(true)}>
                New draft
              </button>
              <Link href="/admin/pricing/bills" className="btn btn-outline-primary btn-sm">
                Bill rates
              </Link>
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={loadData}>
                Refresh
              </button>
            </MoreActions>
          </div>
        }
      />

      <div className="row g-3 mb-4">
        <div className="col-md-3 col-6">
          <div className="card border shadow-none rounded-3 p-3 bg-white h-100">
            <span className="text-muted fs-13 d-block">Rate pairs</span>
            <div className="d-flex align-items-baseline gap-2 mt-1">
              <span className="fs-22 fw-bold text-dark">{rates.length}</span>
              <span className="fs-13 text-muted">tracked</span>
            </div>
          </div>
        </div>
        <div className="col-md-3 col-6">
          <div className="card border shadow-none rounded-3 p-3 bg-white h-100">
            <span className="text-muted fs-13 d-block">Manual overrides</span>
            <div className="d-flex align-items-baseline gap-2 mt-1">
              <span className={`fs-22 fw-bold ${activeOverridesCount > 0 ? 'text-warning' : 'text-success'}`}>
                {activeOverridesCount}
              </span>
              <span className="fs-13 text-muted">active</span>
            </div>
          </div>
        </div>
        <div className="col-md-3 col-6">
          <div className="card border shadow-none rounded-3 p-3 bg-white h-100">
            <span className="text-muted fs-13 d-block">Active corridors</span>
            <div className="d-flex align-items-baseline gap-2 mt-1">
              <span className="fs-22 fw-bold text-dark">{corridors ? corridors.length : 0}</span>
              <span className="fs-13 text-muted">configured</span>
            </div>
          </div>
        </div>
        <div className="col-md-3 col-6">
          <div className="card border shadow-none rounded-3 p-3 bg-white h-100">
            <span className="text-muted fs-13 d-block">Staged versions</span>
            <div className="d-flex align-items-baseline gap-2 mt-1">
              <span className="fs-22 fw-bold text-dark">{drafts ? drafts.length : 0}</span>
              <span className="fs-13 text-muted">pending</span>
            </div>
          </div>
        </div>
      </div>

      {/* Primary Live Exchange Rates & Spreads table */}
      <Card
        title="Live exchange rates & spreads"
        className="shadow-sm border-0 mb-4"
        actions={
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <input
              type="search"
              className="form-control form-control-sm"
              style={{ width: 210 }}
              aria-label="Filter currency pair"
              placeholder="Filter pair (e.g. USD/NGN)"
              value={rateSearch}
              onChange={(e) => setRateSearch(e.target.value)}
            />
          </div>
        }
      >
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0 fs-13">
            <thead className="table-light">
              <tr>
                <th>Pair</th>
                <th className="text-end">Market rate</th>
                <th className="text-end">Effective rate</th>
                <th className="text-end">Spread</th>
                <th className="text-end">Customer rate</th>
                <th className="text-end">Max deviation</th>
                <th>Source</th>
                <th className="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && rates.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center text-muted py-4">
                    Loading exchange rates...
                  </td>
                </tr>
              ) : filteredRates.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center text-muted py-4">
                    No exchange rate pairs found. Click <strong>Add / update pair</strong> to configure one.
                  </td>
                </tr>
              ) : (
                filteredRates.map((item) => {
                  const isOverride = item.override_enabled;
                  return (
                    <tr key={item.pair_key}>
                      <td>
                        <div className="fw-semibold text-dark">{item.pair_key}</div>
                        {item.updated_at && (
                          <div className="text-muted fs-13">Updated {fmtDate(item.updated_at)}</div>
                        )}
                      </td>
                      <td className="text-end">{fmtRate(item.market_rate)}</td>
                      <td className="text-end fw-semibold text-dark">{fmtRate(item.effective_rate)}</td>
                      <td className="text-end">{item.fx_spread_bps} bps</td>
                      <td className="text-end fw-semibold text-success">{fmtRate(item.customer_rate)}</td>
                      <td className="text-end">±{Number(item.max_deviation_pct).toFixed(2)}%</td>
                      <td>
                        <span
                          className={`badge ${
                            isOverride
                              ? 'bg-warning-subtle text-warning-emphasis'
                              : 'bg-success-subtle text-success'
                          }`}
                        >
                          {isOverride ? 'Manual override' : item.source === 'provider' ? 'Live feed' : 'Reference'}
                        </span>
                      </td>
                      <td className="text-end">
                        <div className="d-inline-flex align-items-center gap-1">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary py-1 px-2"
                            onClick={() => openEditModal(item)}
                          >
                            Update rate
                          </button>
                          {isOverride && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary py-1 px-2"
                              disabled={resettingKey === item.pair_key}
                              onClick={() => handleResetOverride(item)}
                            >
                              {resettingKey === item.pair_key ? 'Resetting…' : 'Reset'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="row g-3 mb-4">
        <div className="col-xl-7">
          <Card title="Corridors" className="shadow-sm border-0 h-100">
            {error ? (
              <ErrorState error={error} />
            ) : (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0 fs-13">
                  <thead className="table-light">
                    <tr>
                      <th>Corridor</th>
                      <th>Source currency</th>
                      <th>Target currency</th>
                      <th>Status</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(corridors && corridors.length > 0
                      ? corridors
                      : [
                          { code: 'USD/NGN', source_asset: 'USD', destination_asset: 'NGN', status: 'active' },
                          { code: 'EUR/GHS', source_asset: 'EUR', destination_asset: 'GHS', status: 'active' },
                          { code: 'USDT/KES', source_asset: 'USDT', destination_asset: 'KES', status: 'active' },
                        ]
                    ).map((c: any, i: number) => {
                      const isPaused = c.status === 'paused';
                      const src = c.source_asset || c.source_currency || 'USD';
                      const dst = c.destination_asset || c.target_currency || 'NGN';
                      const matchedRate = rates.find((r) => r.pair_key === `${src}/${dst}`);
                      return (
                        <tr key={i}>
                          <td>
                            <span className="fw-semibold text-dark">{c.code || c.corridor_id || `CORR-${i + 1}`}</span>
                          </td>
                          <td>{src}</td>
                          <td>{dst}</td>
                          <td>
                            <span
                              className={`badge ${
                                isPaused ? 'bg-warning-subtle text-warning-emphasis' : 'bg-success-subtle text-success'
                              }`}
                            >
                              {isPaused ? 'Paused' : 'Active'}
                            </span>
                          </td>
                          <td className="text-end">
                            <div className="d-flex align-items-center justify-content-end gap-1">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary py-1 px-2"
                                onClick={() => {
                                  setAdjustCorridor(c);
                                  setCorridorDeviation(
                                    matchedRate ? String(Number(matchedRate.max_deviation_pct)) : '2.50'
                                  );
                                }}
                              >
                                Bounds
                              </button>
                              <button
                                type="button"
                                className={`btn btn-sm py-1 px-2 ${
                                  isPaused ? 'btn-outline-success' : 'btn-outline-warning'
                                }`}
                                onClick={() => handleToggleCorridorState(c)}
                              >
                                {isPaused ? 'Resume' : 'Pause'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="col-xl-5">
          <Card
            title="Staged pricing versions"
            className="shadow-sm border-0 h-100"
            actions={
              <Link href="/admin/approvals" className="btn btn-outline-secondary btn-sm">
                Approvals
              </Link>
            }
          >
            <DataTable
              columns={['Scope', 'Version', 'Status', 'Action']}
              rows={drafts}
              render={(d) => [
                <span key="s" className="text-dark fw-semibold">
                  {d.scope_key || 'global'}
                </span>,
                <span key="v" className="badge bg-light text-dark border">
                  {d.version}
                </span>,
                <StatusPill key="st" status={d.status || 'draft'} />,
                d.status === 'draft' ? (
                  <button
                    key="p"
                    type="button"
                    className="btn btn-ghost-primary btn-icon btn-sm"
                    title="Promote Draft to Active Production"
                    onClick={() => {
                      setPromoteDraft(d);
                      setPromotionReason('');
                    }}
                  >
                    <i className="ti ti-arrow-big-up fs-lg" />
                  </button>
                ) : (
                  <span key="p" className="badge bg-success-subtle text-success">Promoted</span>
                ),
              ]}
            />
          </Card>
        </div>
      </div>

      {/* Update Exchange Rate Modal */}
      {editOpen && (
        <Modal
          title={isNewPair ? 'Add or update currency pair' : `Update exchange rate (${editFrom}/${editTo})`}
          open={editOpen}
          onClose={() => setEditOpen(false)}
        >
          <form onSubmit={submitRateUpdate}>
            <div className="row g-3 mb-3">
              <div className="col-6">
                <label className="form-label fw-semibold">From currency</label>
                <input
                  type="text"
                  className="form-control text-uppercase"
                  value={editFrom}
                  disabled={!isNewPair}
                  onChange={(e) => setEditFrom(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <div className="col-6">
                <label className="form-label fw-semibold">To currency</label>
                <input
                  type="text"
                  className="form-control text-uppercase"
                  value={editTo}
                  disabled={!isNewPair}
                  onChange={(e) => setEditTo(e.target.value.toUpperCase())}
                  required
                />
              </div>
            </div>

            <div className="form-check form-switch mb-3">
              <input
                className="form-check-input"
                type="checkbox"
                id="overrideEnabledSwitch"
                checked={editOverrideEnabled}
                onChange={(e) => setEditOverrideEnabled(e.target.checked)}
              />
              <label className="form-check-label fw-semibold" htmlFor="overrideEnabledSwitch">
                Use manual rate override
              </label>
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold">
                Manual wholesale rate ({editFrom || 'SRC'} to {editTo || 'DST'})
              </label>
              <input
                type="number"
                step="any"
                min="0.00000001"
                className="form-control"
                placeholder={editMarketRate > 0 ? String(editMarketRate) : 'e.g. 1695.00'}
                value={editOverrideRate}
                disabled={!editOverrideEnabled}
                required={editOverrideEnabled}
                onChange={(e) => setEditOverrideRate(e.target.value)}
              />
              {editMarketRate > 0 && (
                <div className="form-text">Live market / reference rate: {fmtRate(editMarketRate)}</div>
              )}
            </div>

            <div className="row g-3 mb-3">
              <div className="col-6">
                <label className="form-label fw-semibold">FX spread (bps)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="2000"
                  className="form-control"
                  value={editSpreadBps}
                  onChange={(e) => setEditSpreadBps(e.target.value)}
                  required
                />
                <div className="form-text">{((Number(editSpreadBps) || 0) / 100).toFixed(2)}% margin</div>
              </div>
              <div className="col-6">
                <label className="form-label fw-semibold">Max deviation (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="50"
                  className="form-control"
                  value={editMaxDev}
                  onChange={(e) => setEditMaxDev(e.target.value)}
                  required
                />
              </div>
            </div>

            {previewEffective > 0 && (
              <div className="p-3 rounded-3 border bg-light bg-opacity-50 mb-3">
                <div className="d-flex justify-content-between fs-13 mb-1">
                  <span className="text-muted">Effective rate</span>
                  <span className="fw-semibold text-dark">{fmtRate(previewEffective)}</span>
                </div>
                <div className="d-flex justify-content-between fs-13">
                  <span className="text-muted">Customer rate (after spread)</span>
                  <span className="fw-semibold text-success">{fmtRate(previewCustomer)}</span>
                </div>
                {previewDiffPct !== null && (
                  <div className="d-flex justify-content-between fs-13 mt-1 pt-1 border-top">
                    <span className="text-muted">Delta vs market</span>
                    <span className={previewDiffPct >= 0 ? 'text-success fw-semibold' : 'text-danger fw-semibold'}>
                      {previewDiffPct >= 0 ? '+' : ''}
                      {previewDiffPct.toFixed(2)}%
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="mb-3">
              <label className="form-label fw-semibold">Audit reason</label>
              <textarea
                className="form-control"
                rows={2}
                placeholder="Reason for updating this rate or spread..."
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                required
              />
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingRate}>
                {savingRate ? 'Saving…' : 'Save rate update'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Adjust Bounds Modal */}
      {adjustCorridor && (
        <Modal
          title={`Sanity deviation (${adjustCorridor.code || adjustCorridor.corridor_id})`}
          open={Boolean(adjustCorridor)}
          onClose={() => setAdjustCorridor(null)}
        >
          <form onSubmit={handleSaveCorridorAdjust}>
            <div className="mb-3">
              <label className="form-label fw-semibold">Maximum allowed deviation (%)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max="50"
                className="form-control"
                value={corridorDeviation}
                onChange={(e) => setCorridorDeviation(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setAdjustCorridor(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingBounds}>
                {savingBounds ? 'Saving…' : 'Apply threshold'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Stage Draft Modal */}
      {modalOpen && (
        <Modal title="Stage pricing or margin draft" open={modalOpen} onClose={() => setModalOpen(false)}>
          <form onSubmit={submitDraft}>
            <div className="mb-3">
              <label className="form-label fw-semibold">Config table</label>
              <select className="form-select" value={configType} onChange={(e) => setConfigType(e.target.value)}>
                <option value="price_sanity_bounds">Maximum rate change (%)</option>
                <option value="fee_schedules">Fees (spreads & transfer fees)</option>
              </select>
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold">Currency / asset pair</label>
              <input
                type="text"
                className="form-control text-uppercase"
                placeholder="e.g. USDT, USD, EUR, NGN"
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold">Max deviation percentage (%)</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                max="50"
                className="form-control"
                placeholder="2.50"
                value={maxDeviation}
                onChange={(e) => setMaxDeviation(e.target.value)}
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold">Version tag</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. 2026-q3-v1"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                required
              />
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                {submitting ? 'Staging…' : 'Save draft'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Promotion Reason Modal */}
      {promoteDraft && (
        <Modal title="Promote config draft" open={Boolean(promoteDraft)} onClose={() => setPromoteDraft(null)}>
          <form onSubmit={submitPromotion}>
            <div className="mb-3">
              <label className="form-label fw-semibold">Audit rationale</label>
              <textarea
                className="form-control"
                rows={3}
                placeholder="Reason for promoting this pricing schedule to production..."
                value={promotionReason}
                onChange={(e) => setPromotionReason(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setPromoteDraft(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={promoting}>
                {promoting ? 'Promoting…' : 'Promote to live'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
