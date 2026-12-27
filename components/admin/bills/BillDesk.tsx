'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDate, fmtMoney } from '@/lib/format';
import { StatusPill } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams, inDateRange } from '@/lib/dateFilter';
import { categories, demo, pageSize, Payment, Route, samples } from './data';
import { BillDrawer } from './BillDrawer';

const titles = {
  overview: 'Bill payments',
  payments: 'Payments',
  exceptions: 'Exceptions',
  billers: 'Billers',
  providers: 'Providers',
};
type View = keyof typeof titles;
const base = '/admin/bills';
const labels: Record<string, string> = {
  successful: 'Successful',
  failed: 'Failed',
  processing: 'Processing',
  pending: 'Pending',
  reversed: 'Reversed',
  refund_review: 'Refund review',
  investigating: 'Investigating',
  reconciled: 'Reconciled',
};

function ServiceIcon({ category }: { category: string }) {
  return <i aria-hidden="true" className={`bill-icon ti ti-${categories[category]?.[1] || 'receipt'}`} />;
}

function Summary({ routes }: { routes: Route[] }) {
  const currencies = [...new Set(routes.map((r) => r.currency))];
  const [selected, choose] = useState('');
  const currency = currencies.includes(selected) ? selected : currencies.includes('NGN') ? 'NGN' : currencies[0];
  const portfolio = routes.filter((r) => r.currency === currency);
  const sum = (key: 'payments' | 'successful' | 'processing' | 'failed' | 'reversed' | 'volume') =>
    portfolio.reduce((total, r) => total + Number(r[key]), 0);
  const total = sum('payments');
  const groups = Object.entries(categories)
    .map(([id, [name]]) => ({
      id,
      name,
      count: portfolio.filter((r) => r.category === id).reduce((n, r) => n + r.payments, 0),
    }))
    .filter((g) => portfolio.some((r) => r.category === g.id))
    .sort((a, b) => b.count - a.count);
  if (!routes.length) return <p>No billers configured.</p>;
  return (
    <>
      <section className="bill-summary">
        <div>
          <div className="bill-heading">
            <h2>Paid · Last 30 days</h2>
            {currencies.length > 1 && (
              <select aria-label="Currency" value={currency} onChange={(e) => choose(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
          </div>
          <strong>{fmtMoney(sum('volume'), currency)}</strong>
          <span>
            {total.toLocaleString()} payments
            {total > 0 && ` · ${((100 * sum('successful')) / total).toFixed(1)}% successful`}
          </span>
          <div className="mt-1">
            {demo ? `Sample revenue · ${fmtMoney(sum('volume') * 0.01, currency)} at 1%` : 'Revenue unavailable'}
          </div>
        </div>
        {(
          [
            ['processing', 'In progress', 'clock'],
            ['failed', 'Failed', 'alert-circle'],
            ['reversed', 'Reversed', 'arrow-back-up'],
          ] as const
        ).map(([key, label, icon]) => (
          <Link
            key={key}
            href={`${base}/payments?status=${key === 'processing' ? 'in_progress' : key}&currency=${currency}&recent=1`}
          >
            <i className={`ti ti-${icon}`} />
            {label}
            <strong>{sum(key)}</strong>
          </Link>
        ))}
      </section>
      <nav className="bill-services" aria-label="Services">
        {groups.map((group) => (
          <Link key={group.id} href={`${base}/billers?category=${group.id}`}>
            <ServiceIcon category={group.id} />
            <span>{group.name}</span>
            <small>{group.count} payments</small>
          </Link>
        ))}
      </nav>
    </>
  );
}

export function BillDesk({ view }: { view: View }) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Desk view={view} />
    </Suspense>
  );
}

function Desk({ view }: { view: View }) {
  const params = useSearchParams();
  return <Content key={params.toString()} view={view} params={params} />;
}

function Content({ view, params }: { view: View; params: Pick<URLSearchParams, 'get'> }) {
  const overview = view === 'overview';
  const exceptions = view === 'exceptions';
  const directory = view === 'billers' || view === 'providers';
  const [routes, setRoutes] = useState<Route[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const [selected, select] = useState<Route | Payment>();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(params.get('status') || (exceptions ? 'exceptions' : ''));
  const [category, setCategory] = useState(params.get('category') || '');
  const [provider, setProvider] = useState(params.get('provider') || '');
  const [biller, setBiller] = useState(params.get('biller') || '');
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);
  const [recent, setRecent] = useState(params.get('recent') === '1');
  const currency = recent ? params.get('currency') || '' : '';
  const providers = [...new Set(routes.map((r) => r.provider))];
  useEffect(() => {
    const timer = setTimeout(() => {
      const value = search.trim();
      setQuery(!directory && /^\+?[\d ()-]{7,}$/.test(value) ? value.replace(/\D/g, '').slice(-4) : value);
    }, 250);
    return () => clearTimeout(timer);
  }, [search, directory]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    async function load() {
      const mock = demo ? samples() : null;
      const filters = new URLSearchParams({
        q: query,
        status,
        provider,
        biller,
        offset: String(offset),
        currency,
        recent: recent ? '1' : '',
      });
      appendDateParams(filters, dateRange);
      const [catalog, result] = await Promise.all([
        mock ? { items: mock.routes } : api.get<{ items: Route[] }>('/admin/billers'),
        directory || mock ? null : api.get<{ items: Payment[]; more: boolean }>(`/admin/bill-payments?${filters}`),
      ]);
      if (!active) return;
      setRoutes(catalog.items);
      if (directory) return;
      if (mock) {
        const rows = mock.payments.filter((p) => {
          const route = mock.routes.find((r) => r.id === p.biller_id);
          const matches =
            status === 'exceptions'
              ? ['investigating', 'refund_review'].includes(p.review) ||
                (p.review !== 'reconciled' && ['failed', 'processing', 'reversed'].includes(p.status))
              : status === 'in_progress'
                ? ['processing', 'pending'].includes(p.status)
                : status === 'refund_review'
                  ? p.review === status
                  : !status || p.status === status;
          return (
            matches &&
            (!provider || p.provider === provider) &&
            (!biller || p.biller_id === biller) &&
            (!currency || p.currency === currency) &&
            inDateRange(p.created, dateRange) &&
            [p.id, p.reference, p.customer, route?.name, route?.code]
              .join(' ')
              .toLowerCase()
              .includes(query.toLowerCase())
          );
        });
        setPayments(rows.slice(offset, offset + pageSize));
        setMore(rows.length > offset + pageSize);
      } else if (result) {
        setPayments(result.items);
        setMore(result.more);
      }
    }
    load()
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [directory, query, status, provider, biller, offset, revision, recent, currency, dateRange]);

  const filtered = routes.filter(
    (r) =>
      (!category || category === r.category) &&
      (!provider || provider === r.provider) &&
      [r.name, r.provider, r.code].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  );
  const current =
    selected && ('biller_id' in selected ? routes.find((r) => r.id === selected.biller_id) : selected);
  return (
    <main className="bill-desk" aria-busy={loading}>
      <header className="bill-heading">
        <h1 className="page-main-title">{titles[view]}</h1>
        {demo && <span className="me-auto text-muted">Sample data</span>}
        <button
          className="btn btn-light"
          aria-label="Refresh"
          title="Refresh"
          disabled={loading}
          onClick={() => refresh((n) => n + 1)}
        >
          <i className="ti ti-refresh" />
        </button>
      </header>
      {overview && !failed && routes.length > 0 && <Summary routes={routes} />}
      <section className="bill-list">
        {view === 'providers' && <p>Each biller uses one provider. Payments don’t switch providers automatically.</p>}
        {overview && (
          <header className="bill-heading">
            <h2>{search ? 'Results' : 'Recent payments'}</h2>
            <Link href={`${base}/payments`}>View all</Link>
          </header>
        )}
        <div className="bill-filters">
          <input
            className="form-control"
            type="search"
            aria-label={directory ? 'Search services' : 'Search payments'}
            placeholder={directory ? 'Biller, code or provider' : 'Reference, biller or last 4 digits'}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
          />
          {!directory && (
            <DateRangeFilter
              value={dateRange}
              ariaLabel="Filter bill payments by date"
              onChange={(next) => {
                setDateRange(next);
                setOffset(0);
              }}
            />
          )}
          {view === 'billers' && (
            <select
              className="form-select"
              aria-label="Service"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All services</option>
              {Object.entries(categories).map(([id, [name]]) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
          {!directory && !overview && (
            <>
              <select
                className="form-select"
                aria-label="Status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setOffset(0);
                }}
              >
                {exceptions ? (
                  <option value="exceptions">Exceptions</option>
                ) : (
                  <>
                    <option value="">All statuses</option>
                    <option value="in_progress">In progress</option>
                  </>
                )}
                {(exceptions
                  ? ['failed', 'processing', 'reversed', 'refund_review']
                  : ['successful', 'pending', 'processing', 'failed', 'reversed', 'refund_review']
                ).map((key) => (
                  <option key={key} value={key}>
                    {labels[key]}
                  </option>
                ))}
              </select>
              <select
                className="form-select"
                aria-label="Biller"
                value={biller}
                onChange={(e) => {
                  setBiller(e.target.value);
                  setOffset(0);
                }}
              >
                <option value="">All billers</option>
                {routes
                  .filter((r) => !provider || provider === r.provider)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </>
          )}
          {!overview && view !== 'providers' && (
            <select
              className="form-select"
              aria-label="Provider"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setBiller('');
                setOffset(0);
              }}
            >
              <option value="">All providers</option>
              {providers.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          )}
          {recent && (
            <button
              className="btn btn-light"
              onClick={() => {
                setRecent(false);
                setOffset(0);
              }}
            >
              {currency} · 30 days ×
            </button>
          )}
        </div>
        {failed ? (
          <p role="alert">
            Could not load bill data.{' '}
            <button className="btn btn-link" onClick={() => refresh((n) => n + 1)}>
              Retry
            </button>
          </p>
        ) : loading ? (
          <p role="status">Loading…</p>
        ) : directory ? (
          <>
            {!filtered.length && <p>No matching services.</p>}
            {view === 'providers'
              ? providers.map((name) => {
                  const group = filtered.filter((r) => r.provider === name);
                  if (!group.length) return null;
                  const route = group[0];
                  return (
                    <div key={name} className="bill-row">
                      <span>
                        <strong>{name}</strong>
                        <small>
                          {group.filter((r) => r.active).length} of {group.length} billers enabled
                        </small>
                      </span>
                      <StatusPill status={route.provider_active ? route.health : 'disabled'} />
                      <Link href={`${base}/billers?provider=${encodeURIComponent(name)}`}>Routes</Link>
                      <Link href={`${base}/payments?provider=${encodeURIComponent(name)}`}>Payments</Link>
                    </div>
                  );
                })
              : filtered.map((r) => (
                  <button className="bill-row" key={r.id} onClick={() => select(r)}>
                    <span className="bill-name">
                      <ServiceIcon category={r.category} />
                      <span>
                        <strong>{r.name}</strong>
                        <small>{r.code}</small>
                      </span>
                    </span>
                    <span>{r.provider}</span>
                    <StatusPill status={r.pending ? 'pending' : r.active ? 'active' : 'disabled'} />
                    <i className="ti ti-chevron-right" />
                  </button>
                ))}
          </>
        ) : (
          <>
            {!payments.length && <p>No matching payments.</p>}
            {payments.slice(0, overview && !search ? 6 : pageSize).map((p) => {
              const route = routes.find((r) => r.id === p.biller_id);
              return (
                <button className="bill-row payment-row" key={p.id} onClick={() => select(p)}>
                  <span className="bill-name">
                    <ServiceIcon category={route?.category || ''} />
                    <span>
                      <strong>{route?.name || p.provider}</strong>
                      <small>{p.customer}</small>
                    </span>
                  </span>
                  <span>
                    {p.reference || p.id}
                    <small>{fmtDate(p.created, true)}</small>
                  </span>
                  <strong>{fmtMoney(p.amount, p.currency)}</strong>
                  <span>
                    <StatusPill status={p.status} />
                    {p.review && <small>{labels[p.review]}</small>}
                  </span>
                  <i className="ti ti-chevron-right" />
                </button>
              );
            })}
            {(!overview || search) && (offset > 0 || more) && (
              <div className="bill-heading mt-3">
                <button className="btn btn-light" disabled={!offset} onClick={() => setOffset(offset - pageSize)}>
                  Previous
                </button>
                <button className="btn btn-light" disabled={!more} onClick={() => setOffset(offset + pageSize)}>
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </section>
      {selected && current && (
        <BillDrawer
          route={current}
          payment={'biller_id' in selected ? selected : undefined}
          close={() => select(undefined)}
          saved={() => {
            select(undefined);
            refresh((n) => n + 1);
          }}
        />
      )}
    </main>
  );
}
