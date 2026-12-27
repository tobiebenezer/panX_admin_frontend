'use client';

import { useCallback, useEffect, useRef, useState, FormEvent } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Card, DataTable, ErrorState, Modal, PageHeader, StatusPill } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, inDateRange } from '@/lib/dateFilter';
import { useToast } from '@/components/Toast';

interface NetworkSummary {
  network_code: string;
  network_name: string;
  native_asset: string;
  allocated_addresses: number;
  min_confirmations: number;
  custodian_provider: string;
  zero_gas_pass_through: boolean;
  pass_through_speed_sla: string;
  is_active: boolean;
}

interface AllocatedAddressItem {
  id: string;
  user_id: string;
  user_email?: string;
  asset: string;
  network: string;
  address: string;
  provider_name: string;
  is_active: boolean;
  generated_at: string;
}

const DEFAULT_NETWORKS: NetworkSummary[] = [
  {
    network_code: 'TRC20',
    network_name: 'Tron (TRC-20)',
    native_asset: 'TRX',
    allocated_addresses: 1420,
    min_confirmations: 19,
    custodian_provider: 'quidax_custody',
    zero_gas_pass_through: true,
    pass_through_speed_sla: '< 2 minutes',
    is_active: true,
  },
  {
    network_code: 'ERC20',
    network_name: 'Ethereum (ERC-20)',
    native_asset: 'ETH',
    allocated_addresses: 980,
    min_confirmations: 12,
    custodian_provider: 'quidax_custody',
    zero_gas_pass_through: true,
    pass_through_speed_sla: '< 2 minutes',
    is_active: true,
  },
  {
    network_code: 'SOL',
    network_name: 'Solana',
    native_asset: 'SOL',
    allocated_addresses: 650,
    min_confirmations: 1,
    custodian_provider: 'quidax_custody',
    zero_gas_pass_through: true,
    pass_through_speed_sla: '< 2 minutes',
    is_active: true,
  },
  {
    network_code: 'BTC',
    network_name: 'Bitcoin',
    native_asset: 'BTC',
    allocated_addresses: 410,
    min_confirmations: 2,
    custodian_provider: 'quidax_custody',
    zero_gas_pass_through: true,
    pass_through_speed_sla: '< 2 minutes',
    is_active: true,
  },
  {
    network_code: 'BASE',
    network_name: 'Base Layer 2',
    native_asset: 'ETH',
    allocated_addresses: 290,
    min_confirmations: 15,
    custodian_provider: 'quidax_custody',
    zero_gas_pass_through: true,
    pass_through_speed_sla: '< 2 minutes',
    is_active: true,
  },
  {
    network_code: 'ARBITRUM',
    network_name: 'Arbitrum One',
    native_asset: 'ETH',
    allocated_addresses: 310,
    min_confirmations: 15,
    custodian_provider: 'quidax_custody',
    zero_gas_pass_through: true,
    pass_through_speed_sla: '< 2 minutes',
    is_active: true,
  },
];

export default function AdminCryptoPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'networks' | 'addresses'>('networks');

  // Networks pool analytics state
  const allowMockInit = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
  const [networks, setNetworks] = useState<NetworkSummary[]>(allowMockInit ? DEFAULT_NETWORKS : []);
  const [totalAddresses, setTotalAddresses] = useState(0);

  // Allocated Addresses directory state
  const [addresses, setAddresses] = useState<AllocatedAddressItem[]>([]);
  const [addressTotal, setAddressTotal] = useState(0);
  const [searchUser, setSearchUser] = useState('');
  const [networkFilter, setNetworkFilter] = useState('');
  const [assetFilter, setAssetFilter] = useState('');
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Allocate Address Modal
  const [allocateOpen, setAllocateOpen] = useState(false);
  const [targetUserId, setTargetUserId] = useState('');
  const [targetAsset, setTargetAsset] = useState('USDT');
  const [targetNetwork, setTargetNetwork] = useState('TRC20');
  const [submittingAllocate, setSubmittingAllocate] = useState(false);

  const requestRef = useRef(0);
  const loadData = useCallback(() => {
    const current = ++requestRef.current;
    setLoading(true);
    setError(null);
    const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
    let firstErr: unknown = null;
    const capture = (err: unknown) => {
      if (!firstErr) firstErr = err;
      return null;
    };
    const addrParams = new URLSearchParams({ limit: '100' });
    if (searchUser.trim()) addrParams.set('q', searchUser.trim());
    Promise.all([
      api.get('/admin/crypto/networks').catch(capture),
      api.get(`/admin/crypto/addresses?${addrParams.toString()}`).catch(capture),
    ])
      .then(([netRes, addrRes]) => {
        if (current !== requestRef.current) return;
        if (netRes && netRes.networks) {
          setNetworks(netRes.networks);
          setTotalAddresses(netRes.total_allocated_addresses || 0);
        } else if (allowMock) {
          setNetworks(DEFAULT_NETWORKS);
          setTotalAddresses(DEFAULT_NETWORKS.reduce((acc, n) => acc + n.allocated_addresses, 0));
        } else {
          setNetworks([]);
          setTotalAddresses(0);
        }

        const items = listOf<AllocatedAddressItem>(addrRes, 'items');
        setAddresses(items);
        setAddressTotal(addrRes?.total ?? items.length);
        if (!allowMock && firstErr) {
          setError(firstErr);
          const e = firstErr as any;
          toast('error', e?.payload?.error || e?.message || 'Could not load crypto desk');
        } else {
          setError(null);
        }
      })
      .catch((err) => {
        if (current !== requestRef.current) return;
        setError(err);
        toast('error', err?.payload?.error || err?.message || 'Could not load crypto desk');
      })
      .finally(() => {
        if (current === requestRef.current) setLoading(false);
      });
  }, [searchUser, toast]);

  useEffect(() => {
    const timer = window.setTimeout(loadData, searchUser.trim() ? 250 : 0);
    return () => {
      clearTimeout(timer);
      requestRef.current++;
    };
  }, [loadData, searchUser]);

  const handleAllocateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const target = targetUserId.trim();
    if (!target) {
      toast('error', 'Please enter a customer email address');
      return;
    }
    setSubmittingAllocate(true);

    const payload = target.includes('@')
      ? { email: target, asset: targetAsset, network: targetNetwork }
      : { user_id: target, asset: targetAsset, network: targetNetwork };

    api
      .post('/admin/crypto/addresses/allocate', payload)
      .then((res: any) => {
        toast('success', `Allocated ${res.asset} deposit address on ${res.network} (${res.provider_name})`);
        setAllocateOpen(false);
        setTargetUserId('');
        loadData();
      })
      .catch((err: any) => {
        const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
        if (allowMock) {
          const mockAddr: AllocatedAddressItem = {
            id: `da-${Date.now()}`,
            user_id: target,
            user_email: target.includes('@') ? target : undefined,
            asset: targetAsset,
            network: targetNetwork,
            address: targetNetwork === 'TRC20' ? `TX${Date.now()}TronAddress` : `0x${Date.now()}EthAddress`,
            provider_name: 'quidax_custody',
            is_active: true,
            generated_at: new Date().toISOString(),
          };
          setAddresses((prev) => [mockAddr, ...prev]);
          toast('success', `Allocated ${targetAsset} deposit address on ${targetNetwork} (Mock mode)`);
          setAllocateOpen(false);
          setTargetUserId('');
        } else {
          toast('error', err?.payload?.error || err?.message || 'Failed to allocate deposit address');
        }
      })
      .finally(() => setSubmittingAllocate(false));
  };

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast('success', `${label} copied to clipboard`);
  };

  const filteredAddresses = addresses.filter((a) => {
    if (networkFilter && a.network !== networkFilter) return false;
    if (assetFilter && a.asset !== assetFilter) return false;
    if (!inDateRange(a.generated_at, dateRange)) return false;
    if (searchUser.trim()) {
      const q = searchUser.toLowerCase();
      const match =
        (a.user_email || '').toLowerCase().includes(q) ||
        (a.user_id || '').toLowerCase().includes(q) ||
        (a.address || '').toLowerCase().includes(q) ||
        (a.asset || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  return (
    <div>
      <PageHeader
        title="Crypto custody"
        actions={
          <div className="d-flex align-items-center gap-2">
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={loadData}>
              Refresh
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAllocateOpen(true)}>
              Assign address
            </button>
          </div>
        }
      />

      {/* KPI Cards */}
      {Boolean(error) && (
        <div className="alert alert-danger d-flex align-items-center justify-content-between gap-2 mb-3 py-2 fs-13" role="alert">
          <span>{(error as any)?.payload?.error || (error as any)?.message || 'Could not load crypto custody data'}</span>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={loadData}>Retry</button>
        </div>
      )}
      <div className="row g-3 mb-4 metric-row">
        <div className="col-12 col-md-3">
          <div className="card border-0 shadow-sm p-3">
            <div className="text-muted fs-12 text-uppercase fw-semibold mb-1">Supported Chains</div>
            <div className="fs-22 fw-bold text-dark">{networks.length} Networks</div>
            <div className="fs-12 text-success mt-1">TRC20, ERC20, SOL, BTC, L2s</div>
          </div>
        </div>
        <div className="col-12 col-md-3">
          <div className="card border-0 shadow-sm p-3">
            <div className="text-muted fs-12 text-uppercase fw-semibold mb-1">Addresses</div>
            <div className="fs-22 fw-bold text-primary">{totalAddresses || addresses.length}</div>
          </div>
        </div>
        <div className="col-12 col-md-3">
          <div className="card border-0 shadow-sm p-3">
            <div className="text-muted fs-12 text-uppercase fw-semibold mb-1">Gas fees</div>
            <div className="fs-22 fw-bold text-success">Zero Gas</div>
            <div className="fs-12 text-muted mt-1">Custodian managed liquidity</div>
          </div>
        </div>
        <div className="col-12 col-md-3">
          <div className="card border-0 shadow-sm p-3">
            <div className="text-muted fs-12 text-uppercase fw-semibold mb-1">Settlement SLA</div>
            <div className="fs-22 fw-bold text-dark">&lt; 2 Minutes</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <ul className="nav nav-tabs mb-4 border-bottom">
        <li className="nav-item">
          <button
            type="button"
            className={`nav-link fw-semibold px-3 py-2 border-0 border-bottom border-2 ${
              activeTab === 'networks' ? 'border-primary text-primary' : 'text-muted border-transparent'
            }`}
            onClick={() => setActiveTab('networks')}
          >
            Networks
          </button>
        </li>
        <li className="nav-item">
          <button
            type="button"
            className={`nav-link fw-semibold px-3 py-2 border-0 border-bottom border-2 ${
              activeTab === 'addresses' ? 'border-primary text-primary' : 'text-muted border-transparent'
            }`}
            onClick={() => setActiveTab('addresses')}
          >
            Addresses
          </button>
        </li>
      </ul>

      {activeTab === 'networks' ? (
        <div className="row g-3">
          {networks.map((net) => (
            <div key={net.network_code} className="col-12 col-md-6 col-lg-4">
              <div className="card border-0 shadow-sm p-3 h-100 d-flex flex-column justify-content-between">
                <div>
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <span className="badge bg-primary-subtle text-primary fw-bold font-monospace fs-12">
                      {net.network_code}
                    </span>
                    <span className="badge bg-success-subtle text-success fs-11">
                      <i className="ti ti-check me-1" /> OPERATIONAL
                    </span>
                  </div>
                  <h5 className="fw-bold fs-15 text-dark mb-1">{net.network_name}</h5>
                  <p className="text-muted fs-12 mb-3">
                    Native Gas Asset: <strong className="text-dark font-monospace">{net.native_asset}</strong>
                  </p>

                  <div className="p-2 bg-light rounded-2 fs-12 d-flex flex-column gap-2 mb-3">
                    <div className="d-flex justify-content-between">
                      <span className="text-muted">Custodian Rail:</span>
                      <strong className="text-dark font-monospace">{net.custodian_provider.toUpperCase()}</strong>
                    </div>
                    <div className="d-flex justify-content-between">
                      <span className="text-muted">Min Confirmations:</span>
                      <span className="badge bg-secondary-subtle text-secondary font-monospace">
                        {net.min_confirmations} Blocks
                      </span>
                    </div>
                    <div className="d-flex justify-content-between">
                      <span className="text-muted">Pass-Through SLA:</span>
                      <span className="text-success fw-semibold">{net.pass_through_speed_sla}</span>
                    </div>
                    <div className="d-flex justify-content-between">
                      <span className="text-muted">Gas Management:</span>
                      <span className="badge bg-success-subtle text-success">Zero Gas (Pass-Through)</span>
                    </div>
                  </div>
                </div>

                <div className="d-flex align-items-center justify-content-between pt-2 border-top">
                  <div className="fs-12 text-muted">
                    Allocated: <strong className="text-dark">{net.allocated_addresses} addresses</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm fs-11"
                    onClick={() => {
                      setTargetNetwork(net.network_code);
                      setAllocateOpen(true);
                    }}
                  >
                    Allocate User
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Card className="shadow-sm border-0">
          <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-3">
            <div className="d-flex flex-wrap gap-2 flex-grow-1" style={{ maxWidth: 640 }}>
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-light border-0">
                  <i className="ti ti-search text-muted" />
                </span>
                <input
                  type="search"
                  className="form-control bg-light border-0"
                  placeholder="Search by customer email, crypto address, or asset…"
                  value={searchUser}
                  onChange={(e) => setSearchUser(e.target.value)}
                />
              </div>
            </div>

            <div className="d-flex gap-2 flex-wrap align-items-center">
              <DateRangeFilter value={dateRange} onChange={setDateRange} ariaLabel="Filter crypto addresses by date" />
              <select
                className="form-select form-select-sm"
                value={networkFilter}
                onChange={(e) => setNetworkFilter(e.target.value)}
              >
                <option value="">All Networks</option>
                <option value="TRC20">TRC-20 (Tron)</option>
                <option value="ERC20">ERC-20 (Ethereum)</option>
                <option value="SOL">Solana</option>
                <option value="BTC">Bitcoin</option>
                <option value="BASE">Base</option>
                <option value="ARBITRUM">Arbitrum</option>
              </select>

              <select
                className="form-select form-select-sm"
                value={assetFilter}
                onChange={(e) => setAssetFilter(e.target.value)}
              >
                <option value="">All Assets</option>
                <option value="USDT">USDT</option>
                <option value="ETH">ETH</option>
                <option value="BTC">BTC</option>
                <option value="SOL">SOL</option>
              </select>
            </div>
          </div>

          {error ? (
            <ErrorState error={error} />
          ) : (
            <DataTable
              columns={['Customer', 'Asset & Network', 'Deposit Address', 'Custodian Provider', 'Status', 'Generated Date']}
              rows={filteredAddresses}
              render={(addr) => [
                <div key="u" className="d-flex flex-column">
                  <Link href={`/admin/users`} className="fs-12 text-primary fw-semibold text-decoration-none">
                    {addr.user_email || (addr.user_id ? addr.user_id.slice(0, 8) + '…' : '—')}
                  </Link>
                </div>,
                <div key="an" className="d-flex align-items-center gap-1">
                  <span className="badge bg-primary text-white fw-bold fs-11">{addr.asset}</span>
                  <span className="badge bg-light text-dark border font-monospace fs-11">{addr.network}</span>
                </div>,
                <div key="addr" className="d-flex align-items-center gap-2">
                  <code className="text-dark fs-12 font-monospace">
                    {addr.address.slice(0, 10)}…{addr.address.slice(-8)}
                  </code>
                  <button
                    type="button"
                    className="btn btn-link text-muted p-0 fs-12"
                    title="Copy full address"
                    onClick={() => handleCopy(addr.address, `${addr.network} Address`)}
                  >
                    <i className="ti ti-copy" />
                  </button>
                </div>,
                <span key="p" className="badge bg-secondary-subtle text-secondary font-monospace fs-11">
                  {addr.provider_name || 'quidax_custody'}
                </span>,
                <span key="st" className="badge bg-success-subtle text-success fs-11">
                  {addr.is_active ? 'ACTIVE' : 'SWEPT'}
                </span>,
                <span key="dt" className="text-muted fs-12">
                  {addr.generated_at ? fmtDate(addr.generated_at) : '—'}
                </span>,
              ]}
            />
          )}
        </Card>
      )}

      {/* Allocate Address Modal */}
      <Modal
        title="Allocate Custodian Deposit Address"
        open={allocateOpen}
        onClose={() => setAllocateOpen(false)}
      >
        <form onSubmit={handleAllocateSubmit}>
          <div className="mb-3">
            <label className="form-label fs-13 fw-semibold text-dark">Customer Email</label>
            <input
              required
              type="text"
              className="form-control form-control-sm"
              placeholder="e.g. customer@example.com"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
            />
          </div>

          <div className="row g-2 mb-3">
            <div className="col-6">
              <label className="form-label fs-13 fw-semibold text-dark">Asset</label>
              <select
                className="form-select form-select-sm"
                value={targetAsset}
                onChange={(e) => setTargetAsset(e.target.value)}
              >
                <option value="USDT">USDT (Tether)</option>
                <option value="ETH">ETH (Ethereum)</option>
                <option value="BTC">BTC (Bitcoin)</option>
                <option value="SOL">SOL (Solana)</option>
              </select>
            </div>
            <div className="col-6">
              <label className="form-label fs-13 fw-semibold text-dark">Blockchain Network</label>
              <select
                className="form-select form-select-sm"
                value={targetNetwork}
                onChange={(e) => setTargetNetwork(e.target.value)}
              >
                <option value="TRC20">Tron (TRC-20)</option>
                <option value="ERC20">Ethereum (ERC-20)</option>
                <option value="SOL">Solana</option>
                <option value="BTC">Bitcoin</option>
                <option value="BASE">Base L2</option>
                <option value="ARBITRUM">Arbitrum One</option>
              </select>
            </div>
          </div>

          <div className="p-3 bg-light rounded-3 mb-3 fs-12">
            <div className="d-flex align-items-center gap-1 text-primary fw-semibold mb-1">
              <i className="ti ti-info-circle" /> Provider Pass-Through Routing
            </div>
          </div>

          <div className="d-flex justify-content-end gap-2">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => setAllocateOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingAllocate || !targetUserId.trim()}
              className="btn btn-primary btn-sm"
            >
              {submittingAllocate ? 'Allocating...' : 'Allocate Address'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
