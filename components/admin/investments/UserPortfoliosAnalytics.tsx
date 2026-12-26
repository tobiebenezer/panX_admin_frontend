'use client';

import Link from 'next/link';
import { INITIAL_PORTFOLIOS } from '@/lib/investmentConsoleData';
import { fmtMoney } from '@/lib/format';

const maxMove = Math.max(1, ...INITIAL_PORTFOLIOS.map(p => Math.abs(p.changeTodayPct)));

export function UserPortfoliosAnalytics() {
  return (
    <div className="portfolio-analysis">
      <section>
        <h2>Daily return</h2>
        {[...INITIAL_PORTFOLIOS].sort((a, b) => b.changeTodayPct - a.changeTodayPct).map(account => (
          <Link key={account.id} href={`/admin/investments/console?id=${account.id}`}>
            {account.id}
            <span className="return-axis" aria-hidden="true">
              <i style={{
                width: `${Math.abs(account.changeTodayPct) / maxMove * 50}%`,
                [account.changeTodayPct < 0 ? 'right' : 'left']: '50%',
                background: account.changeTodayPct < 0 ? '#ce3750' : 'var(--accent)',
              }} />
            </span>
            <strong>{account.changeTodayPct > 0 ? '+' : ''}{account.changeTodayPct.toFixed(2)}%</strong>
          </Link>
        ))}
      </section>
      {(['USD', 'NGN'] as const).map(currency => {
        const accounts = INITIAL_PORTFOLIOS.filter(p => p.currency === currency);
        const total = accounts.reduce((sum, p) => sum + p.portfolioValue, 0);
        return (
          <section key={currency}>
            <h2>{fmtMoney(total, currency)}</h2>
            <div className="table-responsive">
              <table className="table stack-table mb-0">
                <thead><tr><th>Portfolio</th><th>Value</th><th>Weight</th><th>Cash</th><th>Buying power</th></tr></thead>
                <tbody>
                  {accounts.map(p => (
                    <tr key={p.id}>
                      <td data-label="Portfolio"><Link href={`/admin/investments/console?id=${p.id}`}>{p.id} <i className="ti ti-arrow-up-right" /></Link></td>
                      <td data-label="Value">{fmtMoney(p.portfolioValue, currency)}</td>
                      <td data-label="Weight">{(p.portfolioValue / total * 100).toFixed(1)}%</td>
                      <td data-label="Cash">{fmtMoney(p.cashAtBroker, currency)}</td>
                      <td data-label="Buying power">{fmtMoney(p.buyingPower, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
