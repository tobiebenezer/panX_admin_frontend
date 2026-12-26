'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtMoney, fmtDate, qs } from '@/lib/format';
import { Card, Modal, StatusPill, PageHeader } from '@/components/ui';
import { useToast } from '@/components/Toast';

interface Asset {
  asset?: string; code?: string; symbol?: string; network_code: string; destination_currencies?: string[];
}
function assetCode(row: Asset) { return row.asset || row.code || row.symbol || ''; }
function pairKey(row: Asset) { return `${assetCode(row)}:${row.network_code}`; }
interface Corridor {
  source_asset?: string; destination_asset?: string; status?: string; is_active?: boolean;
  destination_country_iso2?: string; allowed_destination_types?: string[];
  destination_currency?: string; quote_currency?: string; currency?: string; code?: string; name?: string;
}
interface Beneficiary {
  nickname?: string; account_name?: string; destination_type?: string; country_code?: string; destination_masked?: string;
  id?: string; alias?: string; name?: string; destination_country?: string; currency?: string;
}
function recipientName(row: Beneficiary) {
  return [row.nickname || row.account_name || row.alias || row.name, row.destination_masked || row.country_code || row.currency].filter(Boolean).join(' · ') || row.id;
}
interface Quote {
  id?: string;
  destination_amount?: unknown; target_amount?: unknown; receive_amount?: unknown;
  destination_currency?: string; target_currency?: string;
  fee_amount?: unknown; total_fee?: unknown;
  rate?: unknown; effective_rate?: unknown; exchange_rate?: unknown;
  expires_at?: string; locked_until?: string;
}
interface TxEvent {
  label?: string; event_type?: string; to_status?: string; status?: string;
  tone?: string; created_at?: string; at?: string;
}
interface Tx {
  state?: string;
  deposit?: { address: string; asset: string; network: string; memo?: string; expected_amount?: string };
  id?: string; reference?: string; status?: string; created_at?: string;
  events?: TxEvent[];
  deposit_address?: string; deposit_asset?: string; deposit_network?: string; memo?: string;
}

function transactionDetails(tx: Tx): Tx {
  return {
    ...tx,
    status: tx.state || tx.status,
    deposit_address: tx.deposit?.address || tx.deposit_address,
    deposit_asset: tx.deposit?.asset || tx.deposit_asset,
    deposit_network: tx.deposit?.network || tx.deposit_network,
    memo: tx.deposit?.memo || tx.memo,
  };
}

function field<T>(obj: Record<string, any>, names: string[]): T | null {
  for (const n of names) {
    if (obj[n] != null) return obj[n] as T;
  }
  return null;
}

function toneOf(status: unknown): string {
  const map: Record<string, string> = { success: 'tone-success', failed: 'tone-danger', rejected: 'tone-danger' };
  return map[String(status).toLowerCase()] || '';
}

export default function ExchangePage() {
  const { toast } = useToast();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [currencies, setCurrencies] = useState<Corridor[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [amount, setAmount] = useState('');
  const [pair, setPair] = useState('');
  const selected = assets.find(row => pairKey(row) === pair);
  const asset = selected ? assetCode(selected) : '';
  const [targetCurrency, setTargetCurrency] = useState('');
  const [beneficiaryId, setBeneficiaryId] = useState('');
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [countdown, setCountdown] = useState('—');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [tx, setTx] = useState<Tx | null>(null);
  const [events, setEvents] = useState<TxEvent[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([api.get('/assets'), api.get('/corridors'), api.get('/beneficiaries?limit=50')])
      .then(([a, c, b]) => {
        if (!alive) return;
        const assetList = listOf<Asset>(a, 'assets', 'items');
        const corridors = listOf<Corridor>(c, 'corridors', 'currencies', 'items');
        const available = corridors.filter(x => x.is_active !== false && !['inactive', 'disabled', 'paused'].includes(x.status || ''));
        const seenAsset: Record<string, boolean> = {};
        setAssets(
          assetList.filter((x) => {
            const code = assetCode(x);
            if (!code || !x.network_code || seenAsset[pairKey(x)] || !available.some(x => !x.source_asset || x.source_asset === code)) return false;
            seenAsset[pairKey(x)] = true;
            return true;
          })
        );
        setCurrencies(available);
        const recipients = listOf<Beneficiary>(b, 'beneficiaries', 'items');
        setBeneficiaries(recipients);
        const pre = qs('beneficiary');
        if (pre && recipients.some(row => row.id === pre)) setBeneficiaryId(pre);
        if (!Object.keys(seenAsset).length) setQuoteError('No exchange pairs available.');
      })
      .catch(() => { if (alive) setQuoteError('Could not load exchange options. Reload to retry.'); });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
    },
    []
  );

  const startCountdown = useCallback((expiresAt?: string) => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!expiresAt) {
      setCountdown('—');
      return;
    }
    const tick = () => {
      const ms = new Date(expiresAt).getTime() - Date.now();
      if (!Number.isFinite(ms) || ms <= 0) {
        setCountdown('expired');
        if (timerRef.current) clearInterval(timerRef.current);
        return;
      }
      const s = Math.floor(ms / 1000);
      setCountdown(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    };
    tick();
    timerRef.current = setInterval(tick, 500);
  }, []);

  useEffect(() => {
    const id = tx?.id;
    if (!id || /^(completed|settled|failed|rejected|refunded|expired|cancelled)/i.test(tx.status || '')) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const data = await api.get(`/transactions/${encodeURIComponent(id)}`);
        const next = transactionDetails(data.transaction || data);
        if (!active || next.id !== id) return;
        setTx(next);
        if (next.status !== tx.status) setEvents(prev => [...prev, { status: next.status, at: new Date().toISOString() }]);
      } catch {
        if (active) toast('error', 'Status unavailable. Check transactions.');
        return;
      }
      timer = setTimeout(refresh, 10000);
    };
    timer = setTimeout(refresh, 10000);
    return () => { active = false; clearTimeout(timer); };
  }, [tx?.id, tx?.status, toast]);

  async function submitQuote(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!(Number(amount) > 0) || !selected || !targetCurrency) return;
    setQuote(null);
    setQuoteError(null);
    setQuoting(true);
    try {
      const body: Record<string, unknown> = {
        source_asset: asset,
        source_network: selected.network_code,
        source_amount: String(amount),
        destination_currency: targetCurrency,
        destination_type: recipient?.destination_type || 'bank_account',
      };
      const data = await api.post('/quotes', body);
      const q: Quote = data.quote || data;
      if (!q.id) throw new Error('No quote available for this pair.');
      setQuote(q);
      startCountdown(q.expires_at || q.locked_until);
    } catch (err: any) {
      setQuoteError(err.message || 'Could not get a quote');
    } finally {
      setQuoting(false);
    }
  }

  function showTracking(t: Tx) {
    if (timerRef.current) clearInterval(timerRef.current);
    setQuote(null);
    setConfirmOpen(false);
    setTx(t);
    setEvents(t.events || [{ status: t.status, created_at: t.created_at }]);
    setTimeout(() => {
      document.getElementById('trackingSection')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  }

  async function execute() {
    if (!quote?.id || creating || !recipient) return;
    const expiry = quote.expires_at || quote.locked_until;
    if (expiry && !(Date.parse(expiry) > Date.now())) {
      setConfirmOpen(false);
      setQuoteError('Quote expired. Request a new rate.');
      return;
    }
    setCreating(true);
    try {
      const body: Record<string, unknown> = { quote_id: quote.id };
      if (beneficiaryId) body.beneficiary_id = beneficiaryId;
      const data = await api.post('/transactions', body);
      const transaction = data.transaction || data;
      if (!transaction.id && !transaction.reference) throw new Error('Check transactions before retrying.');
      showTracking(transactionDetails(transaction));
    } catch (err: any) {
      toast('error', err.message || 'Could not create transaction');
      setConfirmOpen(false);
    } finally {
      setCreating(false);
    }
  }

  const q = quote;
  useEffect(() => {
    if (quote) document.getElementById('confirmSection')?.scrollIntoView({ block: 'nearest' });
  }, [quote]);
  const destinations = new Map<string, Corridor>();
  for (const row of currencies) {
    if (row.source_asset && row.source_asset !== asset) continue;
    const code = row.destination_currency || row.destination_asset || row.quote_currency || row.currency || row.code;
    if (code && (!selected?.destination_currencies || selected.destination_currencies.includes(code))) destinations.set(code, row);
  }
  const corridor = destinations.get(targetCurrency);
  const eligible = beneficiaries.filter(row =>
    (!targetCurrency || !row.currency || row.currency === targetCurrency) &&
    (!corridor?.destination_country_iso2 || !row.country_code || row.country_code === corridor.destination_country_iso2) &&
    (!corridor?.allowed_destination_types?.length || !row.destination_type || corridor.allowed_destination_types.includes(row.destination_type)));
  const recipient = eligible.find(row => row.id === beneficiaryId);
  const destAmt = q ? field<unknown>(q as any, ['destination_amount', 'target_amount', 'receive_amount']) : null;
  const destCur = q?.destination_currency || q?.target_currency || targetCurrency;
  const feeAmt = q ? field<unknown>(q as any, ['fee_amount', 'total_fee', 'platform_fee']) : null;
  const rateVal = q ? field<unknown>(q as any, ['rate', 'effective_rate', 'exchange_rate', 'mid_market_rate']) : null;

  return (
    <div>
      <PageHeader
        title="Exchange"
        breadcrumb="Exchange"
      />

      <div className="row g-3">
        <div className="col-lg-8">
          <Card
            className="shadow-sm border-0 h-100"
          >
            {quoteError ? (
              <div className="alert alert-danger d-flex align-items-center mb-3" role="alert">
                <i className="ti ti-alert-circle me-2 fs-18 flex-shrink-0" />
                <div className="fs-13">{quoteError}</div>
              </div>
            ) : null}

            <form onSubmit={submitQuote} onChange={() => setQuote(null)}>
              <fieldset disabled={quoting || creating}>
              <div className="row g-3">
                <div className="col-md-6">
                  <label htmlFor="sendAmount" className="form-label">
                    You send
                  </label>
                  <input
                    type="number"
                    id="sendAmount"
                    step="any"
                    min={0}
                    className="form-control"
                    placeholder="100.00"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>

                <div className="col-md-6">
                  <label htmlFor="assetSelect" className="form-label">
                    Asset and network
                  </label>
                  <select
                    id="assetSelect"
                    className="form-select"
                    value={pair}
                    required
                    onChange={(e) => { setPair(e.target.value); setTargetCurrency(''); }}
                  >
                    <option value="">Select asset</option>
                    {assets.map((a) => {
                        return (
                          <option key={pairKey(a)} value={pairKey(a)}>
                            {assetCode(a)} · {a.network_code}
                          </option>
                        );
                      })}
                  </select>
                </div>

                <div className="col-md-6">
                  <label htmlFor="currencySelect" className="form-label">
                    Receive in
                  </label>
                  <select
                    id="currencySelect"
                    className="form-select"
                    value={targetCurrency}
                    required
                    disabled={!asset}
                    onChange={(e) => setTargetCurrency(e.target.value)}
                  >
                    <option value="">Select currency</option>
                    {Array.from(destinations, ([code, c]) => {
                        return (
                          <option key={code} value={code}>
                            {code}
                            {c.name ? ` · ${c.name}` : ''}
                          </option>
                        );
                      })}
                  </select>
                </div>

                <div className="col-md-6">
                  <label htmlFor="beneficiarySelect" className="form-label">
                    Recipient
                  </label>
                  <select
                    id="beneficiarySelect"
                    className="form-select"
                    value={recipient?.id || ''}
                    onChange={(e) => setBeneficiaryId(e.target.value)}
                  >
                    <option value="">Quote only</option>
                    {eligible.map((b) => (
                      <option key={b.id} value={b.id}>
                        {recipientName(b)}
                      </option>
                    ))}
                  </select>
                  {!eligible.length && <Link href="/beneficiaries">Add recipient</Link>}
                </div>
              </div>

              <div className="mt-4">
                <button
                  type="submit"
                  disabled={quoting || !asset || !targetCurrency || !(Number(amount) > 0)}
                  className="btn btn-primary fw-semibold py-2 w-100 d-flex align-items-center justify-content-center"
                >
                  {quoting ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" /> Locking rate…
                    </>
                  ) : (
                    <>
                      Get quote
                    </>
                  )}
                </button>
              </div>
              </fieldset>
            </form>

            {q ? (
              <div id="confirmSection" className="mt-4 pt-3 border-top">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <span className="fs-13 fw-semibold text-muted">Quote</span>
                  <span className="badge bg-warning-subtle text-warning fs-12 px-2 py-1 d-inline-flex align-items-center gap-1">
                    {countdown === 'expired' ? 'Expired' : `Expires in ${countdown}`}
                  </span>
                </div>

                <div className="bg-light rounded p-3 mb-3 border">
                  <div className="d-flex justify-content-between py-2 border-bottom">
                    <span className="text-muted fs-13">Quote Reference</span>
                    <span className="font-monospace fw-semibold fs-13">{(q.id || '').slice(0, 18)}</span>
                  </div>
                  <div className="d-flex justify-content-between py-2 border-bottom">
                    <span className="text-muted fs-13">Fee</span>
                    <span className="fw-semibold fs-13">{feeAmt != null ? fmtMoney(feeAmt, destCur) : '—'}</span>
                  </div>
                  <div className="d-flex justify-content-between py-2 border-bottom">
                    <span className="text-muted fs-13">Effective Rate</span>
                    <span className="fw-semibold fs-13 font-monospace">{rateVal != null ? String(rateVal) : '—'}</span>
                  </div>
                  <div className="d-flex justify-content-between pt-2 align-items-center">
                    <span className="fw-bold text-dark fs-14">You receive</span>
                    <span className="fw-bold text-success fs-18 font-monospace">
                      {destAmt != null ? fmtMoney(destAmt, destCur) : '—'}
                    </span>
                  </div>
                </div>

                <button
                  className="btn btn-success bg-gradient fw-semibold py-2 w-100 d-flex align-items-center justify-content-center shadow-sm"
                  onClick={() => setConfirmOpen(true)}
                  disabled={!q.id || countdown === 'expired' || destAmt == null || !recipient}
                >
                  {recipient ? 'Accept quote' : 'Select a recipient to continue'}
                </button>
              </div>
            ) : null}
          </Card>
        </div>

      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm transfer"
        width="520px"
        footer={
          <>
            <button
              className="btn btn-outline-secondary btn-sm px-3"
              onClick={() => setConfirmOpen(false)}
              disabled={creating}
            >
              Cancel
            </button>
            <button
              className="btn btn-primary btn-sm px-3"
              onClick={execute}
              disabled={creating || !quote?.id || countdown === 'expired'}
            >
              {creating ? (
                <>
                  <span className="spinner-border spinner-border-sm me-1" /> Creating…
                </>
              ) : (
                <>
                  Create transfer
                </>
              )}
            </button>
          </>
        }
      >
        {q ? (
          <div className="bg-light rounded p-3 border">
            <div className="d-flex justify-content-between py-2 border-bottom fs-13">
              <span className="text-muted">You send</span>
              <span className="fw-semibold">{amount} {asset} · {selected?.network_code}</span>
            </div>
            <div className="d-flex justify-content-between py-2 border-bottom fs-13">
              <span className="text-muted">Fee</span>
              <span className="fw-semibold">{feeAmt != null ? fmtMoney(feeAmt, destCur) : '—'}</span>
            </div>
            <div className="d-flex justify-content-between py-2 border-bottom fs-13">
              <span className="text-muted">Rate</span>
              <span className="fw-semibold font-monospace">{rateVal != null ? String(rateVal) : '—'}</span>
            </div>
            {beneficiaryId ? (
              <div className="d-flex justify-content-between py-2 border-bottom fs-13">
                <span className="text-muted">Recipient</span>
                <span className="fw-semibold">
                  {recipient && recipientName(recipient)}
                </span>
              </div>
            ) : null}
            <div className="d-flex justify-content-between py-2 border-bottom fs-13">
              <span className="text-muted">Expires in</span>
              <span className="badge bg-warning-subtle text-warning">{countdown}</span>
            </div>
            <div className="d-flex justify-content-between pt-2 align-items-center">
              <span className="fw-bold text-dark fs-14">You receive</span>
              <span className="fw-bold text-success fs-18 font-monospace">
                {destAmt != null ? fmtMoney(destAmt, destCur) : '—'}
              </span>
            </div>
          </div>
        ) : null}
      </Modal>

      {tx ? (
        <div id="trackingSection" className="mt-4">
          <Card
            title="Transaction Tracking"
            subtitle={`Reference: ${tx.id || tx.reference || '—'}`}
            actions={
              <div className="d-flex gap-2 align-items-center">
                <StatusPill status={tx.status} />
                {tx.id ? (
                  <Link href={`/transactions?tx=${encodeURIComponent(tx.id)}`} className="btn btn-outline-primary btn-sm">
                    Receipt
                  </Link>
                ) : null}
              </div>
            }
          >
            {tx.deposit_address ? (
              <div className="alert alert-info border-info-subtle mb-4">
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="d-flex align-items-center gap-2">
                    <i className="ti ti-info-circle fs-20 text-info" />
                    <strong className="fs-14">Deposit Instructions</strong>
                  </div>
                  <span className="badge bg-info text-white fs-12">
                    {tx.deposit_network || 'Network'}
                  </span>
                </div>
                <p className="text-muted fs-13 mb-2">
                  Send <strong>{tx.deposit?.expected_amount} {tx.deposit_asset}</strong> to:
                </p>
                <div
                  className="bg-white p-2 rounded border d-flex align-items-center justify-content-between font-monospace fs-13 text-break cursor-pointer"
                  style={{ cursor: 'pointer' }}
                  title="Click to copy"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(tx.deposit_address || '');
                      toast('success', 'Deposit address copied');
                    } catch {
                      toast('error', 'Select and copy the address manually.');
                    }
                  }}
                >
                  <span className="text-dark">{tx.deposit_address}</span>
                  <button type="button" className="btn btn-sm btn-light text-primary flex-shrink-0 ms-2">
                    Copy
                  </button>
                </div>
                {tx.memo ? (
                  <div className="mt-2 fs-13 text-muted">
                    Memo / Tag: <span className="font-monospace fw-bold text-dark">{tx.memo}</span>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="position-relative ps-4 border-start ms-2">
              {events.length ? (
                events.map((e, i) => {
                  const label = e.label || e.event_type || e.status || 'update';
                  return (
                    <div key={i} className="mb-3 position-relative">
                      <div
                        className="position-absolute rounded-circle bg-primary"
                        style={{
                          width: 10,
                          height: 10,
                          left: -22,
                          top: 5,
                        }}
                      />
                      <h6 className="fw-semibold mb-0 fs-14 text-capitalize">
                        {String(label).replace(/_/g, ' ')}
                      </h6>
                      <small className="text-muted fs-12">
                        {fmtDate(e.created_at || e.at, true)}
                      </small>
                    </div>
                  );
                })
              ) : (
                <div className="mb-3 position-relative">
                  <div
                    className="position-absolute rounded-circle bg-secondary"
                    style={{ width: 10, height: 10, left: -22, top: 5 }}
                  />
                  <h6 className="fw-semibold mb-0 fs-14">Waiting for updates…</h6>
                </div>
              )}
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
