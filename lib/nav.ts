/* Sidebar navigation configuration for the Institutional Back Office & Control Room */

export interface SubNavItem {
  href: string;
  label: string;
  badge?: string;
  badgeVariant?: string;
}

export interface NavItem {
  id?: string;
  href?: string;
  icon: string;
  label: string;
  badge?: string;
  badgeVariant?: string;
  children?: SubNavItem[];
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

export const ADMIN_NAV: NavSection[] = [
  { label: '', items: [
    { href: '/admin', icon: 'ti-inbox', label: 'Work queue' },
    { href: '/admin/approvals', icon: 'ti-checklist', label: 'Approvals' },
    { href: '/admin/transactions', icon: 'ti-arrows-exchange', label: 'Transactions' },
    { href: '/admin/users', icon: 'ti-users', label: 'Customers' },
    { href: '/admin/disputes', icon: 'ti-headset', label: 'Disputes' },
  ] },
  { label: '', items: [
    { id: 'finance', icon: 'ti-wallet', label: 'Finance', children: [
      { href: '/admin/finance', label: 'Treasury' },
      { href: '/admin/reconciliation', label: 'Reconciliation' },
      { href: '/admin/pricing', label: 'Exchange rates' },
      { href: '/admin/fees', label: 'Fees' },
      { href: '/admin/crypto', label: 'Crypto custody' },
    ] },
    { id: 'risk', icon: 'ti-shield-check', label: 'Risk', children: [
      { href: '/admin/kyc', label: 'Verification' },
      { href: '/admin/compliance', label: 'Compliance' },
      { href: '/admin/legal', label: 'Legal' },
    ] },
    { href: '/admin/executive', icon: 'ti-chart-pie-2', label: 'Reports' },
    { id: 'manage', icon: 'ti-settings', label: 'Administration', children: [
      { href: '/admin/staff', label: 'Staff' },
      { href: '/admin/rbac', label: 'Roles and permissions' },
      { href: '/admin/product', label: 'Communications' },
      { href: '/admin/audit-logs', label: 'Audit log' },
    ] },
  ] },
];

export const BILL_NAV: NavSection[] = [
  { label: '', items: [
    { href: '/admin/bills', icon: 'ti-layout-dashboard', label: 'Overview' },
    { href: '/admin/bills/payments', icon: 'ti-receipt', label: 'Payments' },
    { href: '/admin/bills/billers', icon: 'ti-building-store', label: 'Billers' },
    { href: '/admin/pricing/bills', icon: 'ti-calculator', label: 'Pricing' },
    { href: '/admin/bills/providers', icon: 'ti-plug', label: 'Providers' },
    { href: '/admin/bills/exceptions', icon: 'ti-alert-triangle', label: 'Exceptions' },
  ] },
];

export function isBillRoute(path: string) {
  return BILL_NAV[0].items.some(item => item.href === path.replace(/\/+$/, ''));
}

export const DEV_NAV: NavSection[] = [
  { label: '', items: [
    { href: '/admin/observability', icon: 'ti-activity', label: 'Service health' },
    { href: '/admin/providers', icon: 'ti-plug', label: 'Providers' },
    { href: '/admin/investments/broker-health', icon: 'ti-heart-rate-monitor', label: 'Broker health' },
    { href: '/admin/incidents', icon: 'ti-alert-triangle', label: 'Incidents' },
    { href: '/admin/people', icon: 'ti-phone', label: 'On call' },
  ] },
  { label: '', items: [
    { href: '/admin/engineering', icon: 'ti-terminal-2', label: 'Sandbox' },
    { href: '/admin/control-plane', icon: 'ti-power', label: 'Emergency controls' },
  ] },
];

export const INVESTMENT_NAV: NavSection[] = [
  { label: 'Overview', items: [
    { href: '/admin/investments', icon: 'ti-layout-dashboard', label: 'Investments' },
  ] },
  { label: 'Portfolios', items: [
    { href: '/admin/investments/console', icon: 'ti-briefcase', label: 'Clients' },
    { href: '/admin/investments/portfolios', icon: 'ti-chart-pie', label: 'Analytics' },
    { href: '/admin/investments/advisors', icon: 'ti-users', label: 'Advisors' },
    { href: '/admin/investments/broker-accounts', icon: 'ti-id', label: 'Broker accounts' },
  ] },
  { label: 'Trading', items: [
    { href: '/admin/investments/orders', icon: 'ti-chart-candle', label: 'Orders' },
    { href: '/admin/investments/terminal', icon: 'ti-terminal-2', label: 'Trading terminal' },
  ] },
  { label: 'Assets', items: [
    { href: '/admin/investments/securities', icon: 'ti-chart-bar', label: 'Securities' },
    { href: '/admin/investments/private-equity', icon: 'ti-building', label: 'Private equity' },
  ] },
  { label: 'Settlement', items: [
    { href: '/admin/investments/custody', icon: 'ti-wallet', label: 'Custody' },
    { href: '/admin/investments/dividends', icon: 'ti-cash', label: 'Dividends' },
    { href: '/admin/investments/reconciliation', icon: 'ti-scale', label: 'Reconciliation' },
  ] },
  { label: 'Exceptions', items: [
    { href: '/admin/investments/disputes', icon: 'ti-alert-triangle', label: 'Investment disputes' },
  ] },
];

export const INVESTMENT_SIDEBAR: NavSection[] = [{
  label: '', items: INVESTMENT_NAV.map(group => ({ ...group.items[0], label: group.label })),
}];

export function investmentGroup(path: string) {
  return INVESTMENT_NAV.find(group => group.items.some(item => item.href === path.replace(/\/+$/, '')));
}

export function isDevRoute(path: string) {
  return DEV_NAV.some(section => section.items.some(item => item.href === path.replace(/\/+$/, '')));
}

/* Client preview destinations */
export const CUSTOMER_NAV: NavSection[] = [
  {
    label: 'Client preview',
    items: [
      { href: '/exchange', icon: 'ti-arrows-exchange', label: 'Exchange' },
      { href: '/wallets', icon: 'ti-wallet', label: 'Wallets' },
      { href: '/bills', icon: 'ti-device-mobile', label: 'Bills' },
      { href: '/transactions', icon: 'ti-receipt', label: 'Transactions' },
      { href: '/beneficiaries', icon: 'ti-users', label: 'Beneficiaries' },
      { href: '/disputes', icon: 'ti-headset', label: 'Disputes' },
      { href: '/kyc', icon: 'ti-id', label: 'Identity and limits' },
      { href: '/notifications', icon: 'ti-bell', label: 'Notifications' },
      { href: '/profile', icon: 'ti-user', label: 'Profile' },
      { href: '/settings', icon: 'ti-settings', label: 'Settings' },
    ],
  },
];
