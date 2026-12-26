'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { INITIAL_PORTFOLIOS, INITIAL_RECONCILIATION, INITIAL_DISPUTES, INITIAL_SECURITIES } from '@/lib/investmentConsoleData';

const legacyTabs: Record<string, string> = {
  terminal: 'terminal', portfolios: 'portfolios', private_equity: 'private-equity',
  staff_advisors: 'advisors', orders_custody: 'custody',
};

function LegacyRedirect() {
  const router = useRouter();
  const params = useSearchParams();
  useEffect(() => {
    const tab = params.get('tab');
    if (tab && Object.hasOwn(legacyTabs, tab)) router.replace(`/admin/investments/${legacyTabs[tab]}`);
  }, [params, router]);

  return null;
}

const holdings = INITIAL_PORTFOLIOS.flatMap(account => account.holdings.map(asset => ({ ...asset, account })));
const orders = INITIAL_PORTFOLIOS.flatMap(account => account.orders);
const tasks = [
  { name: 'Failed orders', icon: 'ti-alert-circle', path: 'orders?preview=1&status=FAILED', count: orders.filter(o => o.status === 'FAILED').length },
  { name: 'Pending orders', icon: 'ti-clock', path: 'orders?preview=1&status=PENDING', count: orders.filter(o => o.status === 'PENDING').length },
  { name: 'Holdings mismatches', icon: 'ti-scale', path: 'reconciliation?open=1', count: INITIAL_RECONCILIATION.filter(r => r.status !== 'RESOLVED').length },
  { name: 'Open disputes', icon: 'ti-headset', path: 'disputes?open=1', count: INITIAL_DISPUTES.filter(d => ['UNDER_REVIEW', 'NEW'].includes(d.status)).length },
];
const money = (value: number, currency: string) => value.toLocaleString('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' });
const percent = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;

function HoldingDrawer({ asset, close }: { asset: typeof holdings[number]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const tradable = asset.account.status === 'ACTIVE' && INITIAL_SECURITIES.some(s => s.ticker === asset.ticker && s.enabled);
  return (
    <dialog ref={dialog} className="holding-drawer" aria-label={asset.ticker} onCancel={close}
      onClick={e => { if (e.target === dialog.current) close(); }}>
      <article>
        <header><h2>{asset.ticker}</h2><button className="btn btn-light" aria-label="Close" onClick={close}><i className="ti ti-x" /></button></header>
        <p>{asset.securityName} · {asset.account.market} · Preview</p>
        <dl>
          <dt>Portfolio</dt><dd><Link href={`/admin/investments/console?id=${asset.account.id}`}>{asset.account.id} <i className="ti ti-arrow-up-right" /></Link></dd>
          <dt>Shares</dt><dd>{asset.qty.toLocaleString()}</dd>
          <dt>Average cost</dt><dd>{money(asset.averageCost, asset.currency)}</dd>
          <dt>Last price</dt><dd>{money(asset.lastPrice, asset.currency)}</dd>
          <dt>Market value</dt><dd>{money(asset.value, asset.currency)}</dd>
          <dt>Unrealized return</dt><dd>{percent(asset.gainLossPct)}</dd>
        </dl>
        {tradable ? <>
          <p>Simulated orders only. No funds move.</p>
          <div className="d-flex gap-2">
            {['Buy', 'Sell'].map(side => <Link key={side} className={`btn flex-fill ${side === 'Buy' ? 'btn-primary' : 'btn-outline-danger'}`}
              href={`/admin/investments/orders?preview=1&holding=${asset.id}&side=${side}`}>{side}</Link>)}
          </div>
        </> : <p className="text-danger">{asset.account.attentionReason || 'Trading unavailable'}</p>}
      </article>
    </dialog>
  );
}

export default function InvestmentsPage() {
  const [currency, setCurrency] = useState('USD');
  const [query, setQuery] = useState('');
  const [selected, select] = useState<typeof holdings[number]>();
  const accounts = INITIAL_PORTFOLIOS.filter(p => p.currency === currency);
  const total = accounts.reduce((sum, p) => sum + p.portfolioValue, 0);
  const previous = accounts.reduce((sum, p) => sum + p.portfolioValue / (1 + p.changeTodayPct / 100), 0);
  const positions = holdings.filter(h => h.currency === currency);
  const search = query.trim().toLowerCase();
  const rows = (search ? holdings : positions).filter(h =>
    [h.ticker, h.securityName, h.account.id, h.account.customerId].join(' ').toLowerCase().includes(search));
  return (
    <main className="investment-home">
      <Suspense><LegacyRedirect /></Suspense>
      <header>
        <h1 className="page-main-title">Investments preview</h1>
        <div className="work-filter" role="group" aria-label="Portfolio currency">
          {['USD', 'NGN'].map(c => <button key={c} aria-pressed={currency === c} onClick={() => { setCurrency(c); setQuery(''); }}>{c}</button>)}
        </div>
      </header>
      <div className="investment-summary">
        <section>
          <h2>Assets under management</h2>
          <strong>{money(total, currency)}</strong>
          <p>{total > previous ? '+' : ''}{money(total - previous, currency)} today</p>
          <div className="allocation-bar" aria-hidden="true">
            {positions.map(h => <span key={h.id} style={{ width: `${100 * h.value / total}%` }} />)}
          </div>
          <div className="allocation-key">
            {positions.map(h => <button key={h.id} onClick={() => select(h)}>{h.ticker} {(100 * h.value / total).toFixed(1)}%</button>)}
            <span>Other {(100 * (1 - positions.reduce((sum, h) => sum + h.value, 0) / total)).toFixed(1)}%</span>
          </div>
        </section>
        <section>
          <h2>Needs review</h2>
          {tasks.map(t => <Link key={t.path} href={`/admin/investments/${t.path}`}>
            <i className={`ti ${t.icon}`} />{t.name}<strong>{t.count}</strong><i className="ti ti-chevron-right" />
          </Link>)}
        </section>
      </div>
      <section className="investment-positions">
        <header>
          <h2>Holdings</h2>
          <input type="search" className="form-control" placeholder="Ticker, company or ID" aria-label="Search holdings across currencies"
            value={query} onChange={e => setQuery(e.target.value)} />
        </header>
        <div className="position-line position-labels"><span>Security</span><span>Shares</span><span>Market value</span><span>Unrealized return</span></div>
        {rows.map(h => (
          <button key={h.id} className="position-line" onClick={() => select(h)}>
            <span><strong>{h.ticker}</strong><small>{h.securityName}</small></span>
            <span>{h.qty.toLocaleString()}</span>
            <strong>{money(h.value, h.currency)}</strong>
            <span className={h.gainLossPct < 0 ? 'text-danger' : 'position-gain'}>
              <i style={{ width: `${Math.min(100, Math.abs(h.gainLossPct) * 10)}%` }} />{percent(h.gainLossPct)}
            </span>
            <i className="ti ti-chevron-right" />
          </button>
        ))}
        {!rows.length && <p role="status">No matching holdings.</p>}
      </section>
      {selected && <HoldingDrawer asset={selected} close={() => select(undefined)} />}
    </main>
  );
}
