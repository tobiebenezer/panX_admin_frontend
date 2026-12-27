'use client';

import { LineChart, BarChart, DoughnutChart, Sparkline } from '@/components/charts';

export function UserKycAnalyticsView() {
  const kpis = [
    { label: 'Active retail and KYB', value: '18,420', sub: '+12.4% month over month', spark: [14200, 15100, 15900, 16800, 17500, 18420] },
    { label: 'Verified (full KYC / KYB)', value: '4,890', sub: '26.5% of total base' },
    { label: 'Enhanced monitoring', value: '142', sub: '0.77% flagged for review' },
    { label: 'Average AUM per active user', value: '$803.40', sub: '+6.8% vs prior period', spark: [680, 710, 730, 755, 780, 803.4] },
  ];

  const cohortMonths = ['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct'];
  const cohortRegistrations = [1200, 1450, 1680, 1920, 2150, 2480];

  const tierLabels = ['Unverified (email / phone)', 'Basic (BVN / NIN)', 'Verified (address & KYB)'];
  const tierShares = [38, 35, 27];
  const tierColors = ['#667085', '#1d70c9', '#007453'];

  const wealthBrackets = ['Under $1k', '$1k to $10k', '$10k to $50k', '$50k to $250k', 'Over $250k'];
  const wealthCounts = [11200, 4800, 1650, 620, 150];

  const riskMatrix = [
    { bracket: 'Low risk (automated clearance)', count: '16,210', pct: '88.0%', rule: 'Standard velocity limits ($10k/day)', status: 'Clear', tone: 'is-good' },
    { bracket: 'Medium risk (elevated velocity)', count: '1,840', pct: '10.0%', rule: 'Step-up verification and liveness check', status: 'Monitored', tone: 'is-info' },
    { bracket: 'High risk (AML or PEP match)', count: '228', pct: '1.2%', rule: 'Dual-control compliance signoff required', status: 'Enhanced DD', tone: 'is-warn' },
    { bracket: 'Restricted or blocklisted', count: '142', pct: '0.8%', rule: 'Account frozen and STR review filed', status: 'Restricted', tone: 'is-bad' },
  ];

  return (
    <div className="customers-analytics-wrap d-flex flex-column gap-4">
      <div className="customers-kpi-grid">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="customers-kpi">
            <div className="customers-kpi-label">{kpi.label}</div>
            <div className="customers-kpi-val">{kpi.value}</div>
            <div className="customers-kpi-sub">{kpi.sub}</div>
            {kpi.spark && (
              <div className="mt-2" style={{ height: 26 }}>
                <Sparkline data={kpi.spark} color="#007453" height={26} />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="row g-3">
        <div className="col-12 col-lg-8">
          <div className="customers-analytics-card h-100">
            <h3>Customer acquisition</h3>
            <div style={{ height: 250 }}>
              <LineChart labels={cohortMonths} data={cohortRegistrations} label="Registrations" color="#007453" />
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-4">
          <div className="customers-analytics-card h-100">
            <h3>Verification tier split</h3>
            <div style={{ height: 210 }}>
              <DoughnutChart labels={tierLabels} values={tierShares} colors={tierColors} />
            </div>
            <div className="d-flex justify-content-between mt-3 pt-2 border-top customer-sub">
              <span>Unverified: 38%</span>
              <span>Basic: 35%</span>
              <span>Verified: 27%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="row g-3">
        <div className="col-12 col-lg-6">
          <div className="customers-analytics-card h-100">
            <h3>Balance distribution</h3>
            <div style={{ height: 240 }}>
              <BarChart labels={wealthBrackets} data={wealthCounts} color="#007453" />
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-6">
          <div className="customers-analytics-card h-100">
            <h3>Risk segmentation</h3>
            <div className="table-responsive">
              <table className="customer-inline-table">
                <thead>
                  <tr>
                    <th>Segment</th>
                    <th>Count</th>
                    <th>Share</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {riskMatrix.map((row) => (
                    <tr key={row.bracket}>
                      <td>
                        <div className="fw-semibold">{row.bracket}</div>
                        <div className="customer-sub">{row.rule}</div>
                      </td>
                      <td className="fw-semibold">{row.count}</td>
                      <td className="customer-sub">{row.pct}</td>
                      <td>
                        <span className="customer-status">
                          <span className={`customer-dot ${row.tone}`} aria-hidden="true" />
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
