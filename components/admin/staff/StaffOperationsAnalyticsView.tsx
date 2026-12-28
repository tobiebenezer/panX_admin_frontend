'use client';

import { LineChart, BarChart, DoughnutChart, Sparkline } from '@/components/charts';

export function StaffOperationsAnalyticsView() {
  const kpis = [
    { label: 'Maker-checker SLA avg', value: '4.8 min', sub: 'p95: 14.2 min (target under 30m)' },
    { label: 'Dual signoffs (30d)', value: '1,280', sub: '+8.4% vs prior period', spark: [1050, 1120, 1180, 1210, 1250, 1280] },
    { label: 'On-call incident MTTR', value: '18.5 min', sub: 'Target under 30 min across desks' },
    { label: 'Audit log integrity', value: '100.0%', sub: 'Zero signature validation drift' },
  ];

  const approvalHours = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
  const approvalCounts = [12, 45, 68, 85, 72, 38, 14];

  const deskLabels = ['Treasury ops', 'Compliance & AML', 'Equities custody', 'Onboarding', 'Infra DevOps'];
  const deskVolumes = [420, 380, 240, 150, 90];

  const shiftLabels = ['Lagos desk', 'Nairobi desk', 'London desk', 'Night daemon'];
  const shiftShares = [48, 22, 20, 10];
  const shiftColors = ['#007453', '#1d70c9', '#c56a12', '#667085'];

  const slaLeaderboard = [
    { desk: 'Treasury & FX sweeps', p50: '3.2 min', p95: '8.4 min', breaches: 0, adherence: '100%', status: 'Nominal', tone: 'is-good' },
    { desk: 'Equities block trading', p50: '4.1 min', p95: '11.0 min', breaches: 0, adherence: '100%', status: 'Nominal', tone: 'is-good' },
    { desk: 'AML tier 3 verification', p50: '7.8 min', p95: '22.5 min', breaches: 2, adherence: '98.4%', status: 'Watch', tone: 'is-warn' },
    { desk: 'High-value wallet overrides', p50: '5.0 min', p95: '14.1 min', breaches: 0, adherence: '100%', status: 'Nominal', tone: 'is-good' },
    { desk: 'Custody omnibus reconciliation', p50: '12.0 min', p95: '28.0 min', breaches: 1, adherence: '99.2%', status: 'Nominal', tone: 'is-good' },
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
            <h3>Approvals per hour</h3>
            <div style={{ height: 250 }}>
              <LineChart labels={approvalHours} data={approvalCounts} label="Approvals / hr" color="#007453" />
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-4">
          <div className="customers-analytics-card h-100">
            <h3>Regional desk share</h3>
            <div style={{ height: 210 }}>
              <DoughnutChart labels={shiftLabels} values={shiftShares} colors={shiftColors} />
            </div>
            <div className="d-flex justify-content-between mt-3 pt-2 border-top customer-sub">
              <span>Lagos: 48%</span>
              <span>Nairobi: 22%</span>
              <span>London: 20%</span>
              <span>Night: 10%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="row g-3">
        <div className="col-12 col-lg-6">
          <div className="customers-analytics-card h-100">
            <h3>Dual-control volume (30d)</h3>
            <div style={{ height: 240 }}>
              <BarChart labels={deskLabels} data={deskVolumes} color="#007453" />
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-6">
          <div className="customers-analytics-card h-100">
            <h3>Operational SLA performance</h3>
            <div className="table-responsive">
              <table className="customer-inline-table">
                <thead>
                  <tr>
                    <th>Desk</th>
                    <th>Median SLA</th>
                    <th>p95 SLA</th>
                    <th>Breaches</th>
                    <th>Adherence</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {slaLeaderboard.map((row) => (
                    <tr key={row.desk}>
                      <td className="fw-semibold">{row.desk}</td>
                      <td>{row.p50}</td>
                      <td className="customer-sub">{row.p95}</td>
                      <td>{row.breaches}</td>
                      <td className="fw-semibold">{row.adherence}</td>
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
