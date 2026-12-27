'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useToast } from '@/components/Toast';
import { Modal } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams } from '@/lib/dateFilter';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';

interface TemplateItem {
  id: string;
  channel: 'PUSH' | 'EMAIL' | 'IN_APP_BANNER';
  name: string;
  subject: string;
  lastUpdated: string;
  status: 'PUBLISHED' | 'DRAFT';
}

interface BannerItem {
  id: string;
  title: string;
  message: string;
  target_audience: string;
  severity: 'info' | 'warning' | 'maintenance';
  status: 'active' | 'scheduled' | 'expired';
  cta_label?: string;
  cta_url?: string;
  created_at: string;
  updated_at?: string;
}

interface BroadcastSummary {
  broadcast_id: string;
  title: string;
  subject: string;
  body: string;
  category: string;
  channels: string[];
  target_summary: string;
  recipients_targeted: number;
  email_queued: number;
  in_app_created: number;
  cta_label?: string;
  cta_url?: string;
  created_at: string;
}

interface DeliverySummary {
  queued: number;
  sent: number;
  delivered: number;
  failed: number;
  dead_letter: number;
}

type ChannelMode = 'both' | 'email' | 'in_app';
type TargetMode = 'single_email' | 'segment';
type DeskTab = 'compose' | 'announcements' | 'banners' | 'templates';

const ANNOUNCEMENT_PAGE_SIZE = 10;
const BANNER_PAGE_SIZE = 6;
const TEMPLATE_PAGE_SIZE = 5;

const PRESETS: Record<string, { title: string; subject: string; body: string; category: string; ctaLabel: string; ctaURL: string }> = {
  maintenance: {
    title: 'Scheduled payout maintenance',
    subject: 'Planned NGN bank payout maintenance this Sunday',
    body: 'We are upgrading our local payout rail on Sunday from 01:00 to 03:00 UTC.\n\nCard and crypto deposits will remain available throughout the window. Any queued bank payouts will complete automatically once maintenance finishes.',
    category: 'system',
    ctaLabel: 'View status page',
    ctaURL: 'https://kobotap.com/status',
  },
  feature: {
    title: 'Faster USD and GBP payouts are live',
    subject: 'Send USD and GBP payouts faster on Kobotap',
    body: 'Your account now has access to our upgraded international payout corridor with clearer rates and faster settlement.\n\nOpen Exchange to review live rates before you send.',
    category: 'product',
    ctaLabel: 'Open exchange',
    ctaURL: 'https://kobotap.com/exchange',
  },
  kyc: {
    title: 'Complete verification to unlock higher limits',
    subject: 'Action needed: complete your Kobotap verification',
    body: 'Finish your identity verification to increase your daily transfer limit and unlock international bank payouts.\n\nMost reviews complete within a few minutes.',
    category: 'compliance',
    ctaLabel: 'Complete verification',
    ctaURL: 'https://kobotap.com/kyc',
  },
};

const INITIAL_TEMPLATES: TemplateItem[] = [
  { id: 'TMPL-01', channel: 'PUSH', name: 'Stock order filled', subject: 'Your {{symbol}} order executed at {{price}}', lastUpdated: '2 days ago', status: 'PUBLISHED' },
  { id: 'TMPL-02', channel: 'EMAIL', name: 'Monthly account statement', subject: 'Kobotap statement for {{month}}', lastUpdated: '1 week ago', status: 'PUBLISHED' },
  { id: 'TMPL-03', channel: 'IN_APP_BANNER', name: 'Scheduled maintenance advisory', subject: 'Planned payout rail upgrade on Sunday 01:00 to 03:00 UTC', lastUpdated: 'Just now', status: 'DRAFT' },
];

const SEGMENT_LABELS: Record<string, string> = {
  all_active: 'All active customers',
  verified: 'Verified accounts',
  basic: 'Basic accounts',
  business: 'Business accounts',
  individual: 'Individual accounts',
};

const BANNER_AUDIENCE_LABELS: Record<string, string> = {
  all_active: 'All active accounts',
  verified: 'Verified accounts',
  basic: 'Basic accounts',
  business: 'Business accounts',
  individual: 'Individual accounts',
  us_equities: 'US equities traders',
  ngn_payouts: 'Nigerian bank payout users',
};

const CATEGORY_LABELS: Record<string, string> = {
  product: 'Product update',
  system: 'System notice',
  security: 'Security alert',
  compliance: 'Compliance',
  marketing: 'Marketing',
  transaction: 'Transaction',
};

const SEVERITY_LABELS: Record<string, string> = {
  info: 'Informational',
  warning: 'Urgent warning',
  maintenance: 'Maintenance',
};

function PaginationFooter({
  total,
  page,
  pageSize,
  loading,
  itemLabel,
  onPageChange,
}: {
  total: number;
  page: number;
  pageSize: number;
  loading?: boolean;
  itemLabel: string;
  onPageChange: (nextPage: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : page * pageSize + 1;
  const end = Math.min(total, (page + 1) * pageSize);

  return (
    <div className="comms-pagination">
      <span>
        {total === 0
          ? `0 ${itemLabel}`
          : `Showing ${start}\u2013${end} of ${total} ${itemLabel}`}
      </span>
      <div className="comms-pagination-controls">
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          disabled={loading || page === 0}
          onClick={() => onPageChange(Math.max(0, page - 1))}
        >
          Previous
        </button>
        <span>
          Page {Math.min(page + 1, totalPages)} of {totalPages}
        </span>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          disabled={loading || page + 1 >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export default function CommunicationsPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<DeskTab>('compose');

  // Delivery stats
  const [summary, setSummary] = useState<DeliverySummary | null>(null);

  // Announcements (sent broadcasts) paginated state
  const [broadcasts, setBroadcasts] = useState<BroadcastSummary[]>([]);
  const [broadcastTotal, setBroadcastTotal] = useState(0);
  const [announcementPage, setAnnouncementPage] = useState(0);
  const [announcementDates, setAnnouncementDates] = useState<DateRange>(EMPTY_DATE_RANGE);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(false);
  const [announcementsError, setAnnouncementsError] = useState<string | null>(null);

  // Dashboard banners paginated state
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [bannerTotal, setBannerTotal] = useState(0);
  const [bannerPage, setBannerPage] = useState(0);
  const [bannerStatusFilter, setBannerStatusFilter] = useState<string>('');
  const [bannerDates, setBannerDates] = useState<DateRange>(EMPTY_DATE_RANGE);
  const [loadingBanners, setLoadingBanners] = useState(false);
  const [bannersError, setBannersError] = useState<string | null>(null);

  // Composer state (announcements only)
  const [channelMode, setChannelMode] = useState<ChannelMode>('both');
  const [targetMode, setTargetMode] = useState<TargetMode>('single_email');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [segment, setSegment] = useState('all_active');
  const [category, setCategory] = useState('product');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaURL, setCtaURL] = useState('');
  const [sending, setSending] = useState(false);
  const [presetKey, setPresetKey] = useState('');

  // Live preview state
  const [previewMode, setPreviewMode] = useState<'email' | 'in_app'>('email');
  const [inAppTheme, setInAppTheme] = useState<'light' | 'dark'>('light');

  // Templates tab state
  const [templates, setTemplates] = useState<TemplateItem[]>(INITIAL_TEMPLATES);
  const [templatePage, setTemplatePage] = useState(0);
  const [previewTemplate, setPreviewTemplate] = useState<TemplateItem | null>(null);
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  // New banner modal state
  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerMessage, setBannerMessage] = useState('');
  const [bannerAudience, setBannerAudience] = useState('all_active');
  const [bannerSeverity, setBannerSeverity] = useState<'info' | 'warning' | 'maintenance'>('info');
  const [bannerInitialStatus, setBannerInitialStatus] = useState<'active' | 'scheduled'>('active');
  const [bannerCtaLabel, setBannerCtaLabel] = useState('');
  const [bannerCtaURL, setBannerCtaURL] = useState('');
  const [savingBanner, setSavingBanner] = useState(false);

  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);

  const loadDelivery = useCallback(() => {
    api
      .get('/admin/notifications/delivery-summary')
      .then((res: any) => {
        if (res && typeof res.delivered === 'number') setSummary(res);
      })
      .catch(() => {});
  }, []);

  const loadAnnouncements = useCallback((page = 0, range: DateRange = EMPTY_DATE_RANGE) => {
    setLoadingAnnouncements(true);
    setAnnouncementsError(null);
    const params = new URLSearchParams({
      limit: String(ANNOUNCEMENT_PAGE_SIZE),
      offset: String(page * ANNOUNCEMENT_PAGE_SIZE),
    });
    appendDateParams(params, range);
    api
      .get(`/admin/notifications/broadcasts?${params.toString()}`)
      .then((res: any) => {
        const items = listOf<BroadcastSummary>(res, 'items', 'broadcasts');
        setBroadcasts(items);
        setBroadcastTotal(typeof res?.total === 'number' ? res.total : items.length);
      })
      .catch((err: any) => {
        setBroadcasts([]);
        setAnnouncementsError(err?.payload?.error || err?.message || 'Could not load sent announcements');
      })
      .finally(() => setLoadingAnnouncements(false));
  }, []);

  const loadBanners = useCallback((page = 0, status = '', range: DateRange = EMPTY_DATE_RANGE) => {
    setLoadingBanners(true);
    setBannersError(null);
    const params = new URLSearchParams({
      limit: String(BANNER_PAGE_SIZE),
      offset: String(page * BANNER_PAGE_SIZE),
    });
    if (status) params.set('status', status);
    appendDateParams(params, range);
    api
      .get(`/admin/notifications/banners?${params.toString()}`)
      .then((res: any) => {
        const items = listOf<BannerItem>(res, 'items', 'banners');
        setBanners(items);
        setBannerTotal(typeof res?.total === 'number' ? res.total : items.length);
      })
      .catch((err: any) => {
        setBanners([]);
        setBannersError(err?.payload?.error || err?.message || 'Could not load dashboard banners');
      })
      .finally(() => setLoadingBanners(false));
  }, []);

  useEffect(() => {
    loadDelivery();
    loadAnnouncements(0, EMPTY_DATE_RANGE);
    loadBanners(0, '', EMPTY_DATE_RANGE);
  }, [loadDelivery, loadAnnouncements, loadBanners]);

  const handleChannelChange = (next: ChannelMode) => {
    setChannelMode(next);
    if (next === 'email') setPreviewMode('email');
    if (next === 'in_app') setPreviewMode('in_app');
  };

  const applyPreset = (key: string) => {
    setPresetKey(key);
    const p = PRESETS[key];
    if (!p) return;
    setTitle(p.title);
    setSubject(p.subject);
    setBody(p.body);
    setCategory(p.category);
    setCtaLabel(p.ctaLabel);
    setCtaURL(p.ctaURL);
  };

  const selectedChannels = (): string[] => {
    if (channelMode === 'email') return ['email'];
    if (channelMode === 'in_app') return ['in_app'];
    return ['email', 'in_app'];
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      toast('error', 'Enter a headline and message body.');
      return;
    }
    if (targetMode === 'single_email' && !recipientEmail.trim().includes('@')) {
      toast('error', 'Enter a valid customer email address.');
      return;
    }
    if (ctaURL.trim() && !/^(https?:\/\/|\/(?!\/))/i.test(ctaURL.trim())) {
      toast('error', 'Button link must start with https://, http://, or a single /.');
      return;
    }

    setSending(true);
    try {
      const res: any = await api.post('/admin/notifications/broadcast', {
        channels: selectedChannels(),
        target_mode: targetMode,
        recipient_email: targetMode === 'single_email' ? recipientEmail.trim() : '',
        segment: targetMode === 'segment' ? segment : '',
        category,
        title: title.trim(),
        subject: subject.trim() || title.trim(),
        body: body.trim(),
        cta_label: ctaLabel.trim(),
        cta_url: ctaURL.trim(),
      });
      const emailCount = res?.email_queued ?? 0;
      const inAppCount = res?.in_app_created ?? 0;
      toast(
        'success',
        `Announcement queued for ${res?.recipients_targeted ?? 1} recipient${res?.recipients_targeted === 1 ? '' : 's'} (${emailCount} email, ${inAppCount} in-app).`
      );
      setTitle('');
      setSubject('');
      setBody('');
      setCtaLabel('');
      setCtaURL('');
      setPresetKey('');
      setAnnouncementPage(0);
      loadDelivery();
      loadAnnouncements(0, announcementDates);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Could not send announcement');
    } finally {
      setSending(false);
    }
  };

  const duplicateToComposer = (item: BroadcastSummary) => {
    const hasEmail = item.channels?.includes('email');
    const hasInApp = item.channels?.includes('in_app');
    setChannelMode(hasEmail && hasInApp ? 'both' : hasEmail ? 'email' : 'in_app');
    setTitle(item.title || '');
    setSubject(item.subject || item.title || '');
    setBody(item.body || '');
    setCategory(item.category || 'product');
    setCtaLabel(item.cta_label || '');
    setCtaURL(item.cta_url || '');
    setActiveTab('compose');
    toast('info', 'Loaded into composer.');
  };

  const handleToggleTemplateStatus = (tmpl: TemplateItem) => {
    const nextStatus = tmpl.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    setTemplates((prev) =>
      prev.map((t) => (t.id === tmpl.id ? { ...t, status: nextStatus, lastUpdated: 'Just now' } : t))
    );
    toast('success', `Template ${tmpl.name} moved to ${nextStatus.toLowerCase()}.`);
  };

  const handleSendTestDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewTemplate || !testRecipient.trim()) return;
    setSendingTest(true);
    try {
      await api.post('/admin/notifications/broadcast', {
        channels: [previewTemplate.channel === 'EMAIL' ? 'email' : 'in_app'],
        target_mode: 'single_email',
        recipient_email: testRecipient.trim(),
        category: 'product',
        title: previewTemplate.name,
        subject: previewTemplate.subject,
        body: previewTemplate.subject,
      });
      toast('success', `Test sent to ${testRecipient.trim()}.`);
      setPreviewTemplate(null);
      setTestRecipient('');
      setAnnouncementPage(0);
      loadDelivery();
      loadAnnouncements(0, announcementDates);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Test dispatch failed');
    } finally {
      setSendingTest(false);
    }
  };

  const handleCreateBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bannerTitle.trim() || !bannerMessage.trim()) return;
    if (bannerCtaURL.trim() && !/^(https?:\/\/|\/(?!\/))/i.test(bannerCtaURL.trim())) {
      toast('error', 'Button link must start with https://, http://, or a single /.');
      return;
    }
    setSavingBanner(true);
    try {
      await api.post('/admin/notifications/banners', {
        title: bannerTitle.trim(),
        message: bannerMessage.trim(),
        target_audience: bannerAudience,
        severity: bannerSeverity,
        status: bannerInitialStatus,
        cta_label: bannerCtaLabel.trim(),
        cta_url: bannerCtaURL.trim(),
      });
      toast('success', bannerInitialStatus === 'active' ? 'Dashboard banner published.' : 'Dashboard banner scheduled.');
      setBannerModalOpen(false);
      setBannerTitle('');
      setBannerMessage('');
      setBannerCtaLabel('');
      setBannerCtaURL('');
      setBannerInitialStatus('active');
      setBannerPage(0);
      loadBanners(0, bannerStatusFilter, bannerDates);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Could not save banner');
    } finally {
      setSavingBanner(false);
    }
  };

  const handleToggleBannerStatus = async (ban: BannerItem) => {
    const nextStatus: BannerItem['status'] = ban.status === 'active' ? 'expired' : 'active';
    try {
      await api.patch(`/admin/notifications/banners/${encodeURIComponent(ban.id)}/status`, {
        status: nextStatus,
      });
      toast('success', `Banner ${ban.title} set to ${nextStatus}.`);
      loadBanners(bannerPage, bannerStatusFilter, bannerDates);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Could not update banner status');
    }
  };

  const handleDeleteBanner = async (ban: BannerItem) => {
    try {
      await api.del(`/admin/notifications/banners/${encodeURIComponent(ban.id)}`);
      toast('success', `Banner ${ban.title} deleted.`);
      const nextPage = banners.length === 1 && bannerPage > 0 ? bannerPage - 1 : bannerPage;
      setBannerPage(nextPage);
      loadBanners(nextPage, bannerStatusFilter, bannerDates);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Could not delete banner');
    }
  };

  const handleRefresh = () => {
    loadDelivery();
    loadAnnouncements(announcementPage, announcementDates);
    loadBanners(bannerPage, bannerStatusFilter, bannerDates);
  };

  const previewHeadline = title.trim() || 'Your headline appears here';
  const previewSubject = subject.trim() || title.trim() || 'Kobotap update';
  const previewBody =
    body.trim() ||
    'Write your message on the left to see how customers read it in their email inbox and inside the Kobotap app.';
  const previewTo =
    targetMode === 'single_email'
      ? recipientEmail.trim() || 'customer@example.com'
      : SEGMENT_LABELS[segment] || 'All active customers';
  const showCTA = Boolean(ctaLabel.trim() && ctaURL.trim());

  const visibleTemplates = templates.slice(
    templatePage * TEMPLATE_PAGE_SIZE,
    (templatePage + 1) * TEMPLATE_PAGE_SIZE
  );

  return (
    <div className="comms-desk">
      <header className="comms-head">
        <h1>Communications</h1>
        <div className="d-flex align-items-center gap-2">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
            onClick={handleRefresh}
          >
            <i className="ti ti-refresh" aria-hidden="true" /> Refresh
          </button>
          <Link href="/admin/approvals" className="btn btn-outline-secondary btn-sm">
            Approvals
          </Link>
        </div>
      </header>

      <section className="comms-pulse" aria-label="Notification delivery summary">
        <div className="comms-pulse-cell">
          <span className="comms-pulse-label">Delivered</span>
          <strong className="comms-pulse-value">{summary ? summary.delivered : '0'}</strong>
        </div>
        <div className="comms-pulse-cell">
          <span className="comms-pulse-label">Sent</span>
          <strong className="comms-pulse-value">{summary ? summary.sent : '0'}</strong>
        </div>
        <div className="comms-pulse-cell">
          <span className="comms-pulse-label">Queued</span>
          <strong className="comms-pulse-value">{summary ? summary.queued : '0'}</strong>
        </div>
        <div className="comms-pulse-cell">
          <span className="comms-pulse-label">Failed</span>
          <strong className="comms-pulse-value">{summary ? summary.failed : '0'}</strong>
        </div>
      </section>

      <section className="comms-sheet">
        <div className="comms-tabs" role="tablist" aria-label="Communications views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'compose'}
            className="comms-tab"
            onClick={() => setActiveTab('compose')}
          >
            Compose
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'announcements'}
            className="comms-tab"
            onClick={() => setActiveTab('announcements')}
          >
            Announcements ({broadcastTotal})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'banners'}
            className="comms-tab"
            onClick={() => setActiveTab('banners')}
          >
            Banners ({bannerTotal})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'templates'}
            className="comms-tab"
            onClick={() => setActiveTab('templates')}
          >
            Templates ({templates.length})
          </button>
        </div>

        {/* Compose Announcements Studio + Live Preview */}
        {activeTab === 'compose' && (
          <div className="comms-studio">
            <form className="comms-form" onSubmit={handleSend}>
              <div className="comms-row-2">
                <div className="comms-field-group">
                  <label className="comms-field-label">Channel</label>
                  <div className="comms-seg" role="group" aria-label="Delivery channel">
                    <button type="button" aria-pressed={channelMode === 'both'} onClick={() => handleChannelChange('both')}>
                      Both
                    </button>
                    <button type="button" aria-pressed={channelMode === 'email'} onClick={() => handleChannelChange('email')}>
                      Email
                    </button>
                    <button type="button" aria-pressed={channelMode === 'in_app'} onClick={() => handleChannelChange('in_app')}>
                      In-app
                    </button>
                  </div>
                </div>

                <div className="comms-field-group">
                  <label className="comms-field-label" htmlFor="comms-preset">Start from preset</label>
                  <select
                    id="comms-preset"
                    className="form-select form-select-sm"
                    value={presetKey}
                    onChange={(e) => applyPreset(e.target.value)}
                  >
                    <option value="">Blank message</option>
                    <option value="maintenance">Scheduled maintenance</option>
                    <option value="feature">New feature announcement</option>
                    <option value="kyc">Verification reminder</option>
                  </select>
                </div>
              </div>

              <div className="comms-field-group">
                <label className="comms-field-label">Audience</label>
                <div className="comms-seg mb-2" role="group" aria-label="Target audience mode">
                  <button type="button" aria-pressed={targetMode === 'single_email'} onClick={() => setTargetMode('single_email')}>
                    Specific customer
                  </button>
                  <button type="button" aria-pressed={targetMode === 'segment'} onClick={() => setTargetMode('segment')}>
                    Customer segment
                  </button>
                </div>
                {targetMode === 'single_email' ? (
                  <input
                    type="email"
                    className="form-control form-control-sm"
                    placeholder="customer@example.com"
                    aria-label="Customer email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    required
                  />
                ) : (
                  <select
                    className="form-select form-select-sm"
                    aria-label="Customer segment"
                    value={segment}
                    onChange={(e) => setSegment(e.target.value)}
                  >
                    <option value="all_active">All active customers</option>
                    <option value="verified">Verified accounts</option>
                    <option value="basic">Basic accounts</option>
                    <option value="business">Business accounts</option>
                    <option value="individual">Individual accounts</option>
                  </select>
                )}
              </div>

              <div className="comms-row-2">
                <div className="comms-field-group">
                  <label className="comms-field-label" htmlFor="comms-title">Headline</label>
                  <input
                    id="comms-title"
                    type="text"
                    maxLength={160}
                    className="form-control form-control-sm"
                    placeholder="Faster USD payouts are live"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="comms-field-group">
                  <label className="comms-field-label" htmlFor="comms-category">Category</label>
                  <select
                    id="comms-category"
                    className="form-select form-select-sm"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="product">Product update</option>
                    <option value="system">System notice</option>
                    <option value="security">Security alert</option>
                    <option value="compliance">Compliance</option>
                    <option value="marketing">Marketing</option>
                    <option value="transaction">Transaction</option>
                  </select>
                </div>
              </div>

              {channelMode !== 'in_app' && (
                <div className="comms-field-group">
                  <label className="comms-field-label" htmlFor="comms-subject">Email subject</label>
                  <input
                    id="comms-subject"
                    type="text"
                    maxLength={160}
                    className="form-control form-control-sm"
                    placeholder={title.trim() || 'Defaults to the headline above'}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </div>
              )}

              <div className="comms-field-group">
                <label className="comms-field-label" htmlFor="comms-body">Message</label>
                <textarea
                  id="comms-body"
                  rows={5}
                  maxLength={5000}
                  className="form-control form-control-sm"
                  placeholder="Write a clear, concise message for customers."
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  required
                />
              </div>

              <div className="comms-row-2">
                <div className="comms-field-group">
                  <label className="comms-field-label" htmlFor="comms-cta-label">Button label (optional)</label>
                  <input
                    id="comms-cta-label"
                    type="text"
                    maxLength={48}
                    className="form-control form-control-sm"
                    placeholder="Open exchange"
                    value={ctaLabel}
                    onChange={(e) => setCtaLabel(e.target.value)}
                  />
                </div>
                <div className="comms-field-group">
                  <label className="comms-field-label" htmlFor="comms-cta-url">Button link (optional)</label>
                  <input
                    id="comms-cta-url"
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="https://kobotap.com/exchange"
                    value={ctaURL}
                    onChange={(e) => setCtaURL(e.target.value)}
                  />
                </div>
              </div>

              <div className="comms-form-foot">
                <span className="customer-sub">
                  {channelMode === 'both'
                    ? 'Sends email and in-app announcement'
                    : channelMode === 'email'
                    ? 'Sends branded email via Kobotap mail'
                    : 'Delivers to customer inbox'}
                </span>
                <button type="submit" className="btn btn-primary btn-sm" disabled={sending}>
                  {sending ? 'Sending...' : 'Send announcement'}
                </button>
              </div>
            </form>

            <aside className="comms-preview-pane" aria-label="Live announcement preview">
              <div className="comms-preview-head">
                <h2>Live preview</h2>
                <div className="d-flex align-items-center gap-2">
                  <div className="comms-seg" role="group" aria-label="Preview format">
                    <button
                      type="button"
                      aria-pressed={previewMode === 'email'}
                      onClick={() => setPreviewMode('email')}
                    >
                      Email
                    </button>
                    <button
                      type="button"
                      aria-pressed={previewMode === 'in_app'}
                      onClick={() => setPreviewMode('in_app')}
                    >
                      In-app
                    </button>
                  </div>
                  {previewMode === 'in_app' && (
                    <div className="comms-seg" role="group" aria-label="In-app preview theme">
                      <button type="button" aria-pressed={inAppTheme === 'light'} onClick={() => setInAppTheme('light')}>
                        Light
                      </button>
                      <button type="button" aria-pressed={inAppTheme === 'dark'} onClick={() => setInAppTheme('dark')}>
                        Dark
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {previewMode === 'email' ? (
                <div className="comms-email-shell">
                  <div className="comms-email-chrome">
                    <span>From: <strong>Kobotap &lt;noreply@kobotap.com&gt;</strong></span>
                    <span>To: <strong>{previewTo}</strong></span>
                    <span>Subject: <strong>{previewSubject}</strong></span>
                  </div>
                  <div className="comms-email-canvas">
                    <div className="comms-email-card">
                      <div className="comms-email-bar" />
                      <div className="comms-email-logo">
                        <img src="/branding/kobotap-wordmark-color.svg" alt="Kobotap" />
                      </div>
                      <div className="comms-email-content">
                        <h3>{previewHeadline}</h3>
                        <p>{previewBody}</p>
                        {showCTA && <span className="comms-email-cta">{ctaLabel.trim()}</span>}
                      </div>
                      <div className="comms-email-foot">
                        © 2026 Kobotap. Send, convert, and invest in one tap.
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className={`comms-inapp-stage ${inAppTheme === 'dark' ? 'is-dark' : ''}`}>
                  <div>
                    <div className="comms-mock-label">Notification inbox item</div>
                    <div className="comms-inbox-card">
                      <div className="comms-inbox-icon" aria-hidden="true">
                        <i className={`ti ${category === 'security' ? 'ti-shield-check' : category === 'system' ? 'ti-info-circle' : 'ti-bell'}`} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="comms-inbox-head">
                          <strong>{previewHeadline}</strong>
                          <span className="comms-inbox-unread" aria-label="Unread" />
                        </div>
                        <p className="comms-inbox-body">{previewBody}</p>
                        <div className="comms-inbox-meta">
                          <span>{CATEGORY_LABELS[category] || category}</span>
                          <span>Just now</span>
                          {showCTA && <span className="comms-inbox-cta">{ctaLabel.trim()}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {/* Separated Paginated Announcements Tab */}
        {activeTab === 'announcements' && (
          <div className="comms-history-pad">
            <div className="comms-section-bar">
              <h2>Sent announcements</h2>
              <div className="comms-filter-row">
                <DateRangeFilter
                  value={announcementDates}
                  ariaLabel="Filter announcements by date"
                  onChange={(next) => {
                    setAnnouncementDates(next);
                    setAnnouncementPage(0);
                    loadAnnouncements(0, next);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setActiveTab('compose')}
                >
                  New announcement
                </button>
              </div>
            </div>
            {announcementsError && (
              <div className="customers-error m-3" role="alert">
                <span>{announcementsError}</span>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger"
                  onClick={() => loadAnnouncements(announcementPage, announcementDates)}
                >
                  Retry
                </button>
              </div>
            )}
            <div className="customers-table-wrap">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Announcement</th>
                    <th>Channels</th>
                    <th>Audience</th>
                    <th>Delivery</th>
                    <th>Sent</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingAnnouncements ? (
                    <tr>
                      <td colSpan={6} className="customer-empty">Loading sent announcements...</td>
                    </tr>
                  ) : broadcasts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="customer-empty">
                        No announcements sent yet. Use Compose to send your first email or in-app announcement.
                      </td>
                    </tr>
                  ) : (
                    broadcasts.map((item) => (
                      <tr key={item.broadcast_id}>
                        <td data-label="Announcement">
                          <div className="fw-semibold">{item.title}</div>
                          <div className="customer-sub">
                            {item.body.slice(0, 96)}{item.body.length > 96 ? '...' : ''}
                          </div>
                        </td>
                        <td data-label="Channels">
                          {(item.channels || []).map((c) => (c === 'in_app' ? 'In-app' : 'Email')).join(', ') || 'None'}
                        </td>
                        <td data-label="Audience">{item.target_summary}</td>
                        <td data-label="Delivery">
                          <span className="customer-sub">
                            {item.email_queued} email, {item.in_app_created} in-app
                          </span>
                        </td>
                        <td data-label="Sent" className="customer-sub">
                          {item.created_at ? fmtDate(item.created_at) : ''}
                        </td>
                        <td data-label="Action">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => duplicateToComposer(item)}
                          >
                            Reuse
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationFooter
              total={broadcastTotal}
              page={announcementPage}
              pageSize={ANNOUNCEMENT_PAGE_SIZE}
              loading={loadingAnnouncements}
              itemLabel="announcements"
              onPageChange={(next) => {
                setAnnouncementPage(next);
                loadAnnouncements(next, announcementDates);
              }}
            />
          </div>
        )}

        {/* Separated Paginated Banners Tab */}
        {activeTab === 'banners' && (
          <div className="comms-history-pad">
            <div className="comms-section-bar">
              <h2>Dashboard banners</h2>
              <div className="comms-filter-row">
                <DateRangeFilter
                  value={bannerDates}
                  ariaLabel="Filter banners by date"
                  onChange={(next) => {
                    setBannerDates(next);
                    setBannerPage(0);
                    loadBanners(0, bannerStatusFilter, next);
                  }}
                />
                <select
                  className="form-select form-select-sm"
                  aria-label="Filter banners by status"
                  style={{ width: 'auto', minWidth: 140 }}
                  value={bannerStatusFilter}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setBannerStatusFilter(nextStatus);
                    setBannerPage(0);
                    loadBanners(0, nextStatus, bannerDates);
                  }}
                >
                  <option value="">All statuses</option>
                  <option value="active">Active</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="expired">Expired</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setBannerModalOpen(true)}
                >
                  New banner
                </button>
              </div>
            </div>
            {bannersError && (
              <div className="customers-error m-3" role="alert">
                <span>{bannersError}</span>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger"
                  onClick={() => loadBanners(bannerPage, bannerStatusFilter, bannerDates)}
                >
                  Retry
                </button>
              </div>
            )}
            <div className="customers-table-wrap">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Banner</th>
                    <th>Audience</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingBanners ? (
                    <tr>
                      <td colSpan={6} className="customer-empty">Loading dashboard banners...</td>
                    </tr>
                  ) : banners.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="customer-empty">
                        No dashboard banners match this filter.
                      </td>
                    </tr>
                  ) : (
                    banners.map((b) => (
                      <tr key={b.id}>
                        <td data-label="Banner">
                          <div className="fw-semibold">{b.title}</div>
                          <div className="customer-sub">{b.message}</div>
                        </td>
                        <td data-label="Audience">
                          {BANNER_AUDIENCE_LABELS[b.target_audience] || b.target_audience}
                        </td>
                        <td data-label="Severity">
                          {SEVERITY_LABELS[b.severity] || b.severity}
                        </td>
                        <td data-label="Status">
                          <span className="customer-status">
                            <span
                              className={`customer-dot ${
                                b.status === 'active' ? 'is-good' : b.status === 'scheduled' ? 'is-warn' : ''
                              }`}
                              aria-hidden="true"
                            />
                            {b.status === 'active'
                              ? 'Active'
                              : b.status === 'scheduled'
                              ? 'Scheduled'
                              : 'Expired'}
                          </span>
                        </td>
                        <td data-label="Created" className="customer-sub">
                          {b.created_at ? fmtDate(b.created_at) : ''}
                        </td>
                        <td data-label="Actions">
                          <div className="customer-row-actions">
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary"
                              onClick={() => handleToggleBannerStatus(b)}
                            >
                              {b.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary"
                              aria-label={`Delete banner ${b.title}`}
                              onClick={() => handleDeleteBanner(b)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationFooter
              total={bannerTotal}
              page={bannerPage}
              pageSize={BANNER_PAGE_SIZE}
              loading={loadingBanners}
              itemLabel="banners"
              onPageChange={(next) => {
                setBannerPage(next);
                loadBanners(next, bannerStatusFilter, bannerDates);
              }}
            />
          </div>
        )}

        {/* System Templates Tab */}
        {activeTab === 'templates' && (
          <div className="comms-history-pad">
            <div className="comms-section-bar">
              <h2>System templates</h2>
            </div>
            <div className="customers-table-wrap">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Channel</th>
                    <th>Template</th>
                    <th>Pattern</th>
                    <th>Status</th>
                    <th>Updated</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTemplates.map((t) => (
                    <tr key={t.id}>
                      <td>{t.channel.replaceAll('_', ' ')}</td>
                      <td className="fw-semibold">{t.name}</td>
                      <td className="customer-sub">{t.subject}</td>
                      <td>
                        <span className="customer-status">
                          <span className={`customer-dot ${t.status === 'PUBLISHED' ? 'is-good' : 'is-warn'}`} aria-hidden="true" />
                          {t.status === 'PUBLISHED' ? 'Published' : 'Draft'}
                        </span>
                      </td>
                      <td className="customer-sub">{t.lastUpdated}</td>
                      <td>
                        <div className="customer-row-actions">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => setPreviewTemplate(t)}
                          >
                            Send test
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => handleToggleTemplateStatus(t)}
                          >
                            {t.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            aria-label={`Notes for ${t.name}`}
                            onClick={() => setNotesTarget({ id: t.id, title: t.name })}
                          >
                            <i className="ti ti-notes" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationFooter
              total={templates.length}
              page={templatePage}
              pageSize={TEMPLATE_PAGE_SIZE}
              itemLabel="templates"
              onPageChange={setTemplatePage}
            />
          </div>
        )}
      </section>

      {/* Send Test Modal */}
      {previewTemplate && (
        <Modal
          title={`Send test (${previewTemplate.name})`}
          open={Boolean(previewTemplate)}
          onClose={() => setPreviewTemplate(null)}
        >
          <form onSubmit={handleSendTestDispatch}>
            <dl className="customer-kv mb-3">
              <div>
                <dt>Channel</dt>
                <dd>{previewTemplate.channel.replaceAll('_', ' ')}</dd>
              </div>
              <div>
                <dt>Pattern</dt>
                <dd>{previewTemplate.subject}</dd>
              </div>
            </dl>
            <div className="mb-3">
              <label className="form-label" htmlFor="test-recipient">Recipient email</label>
              <input
                id="test-recipient"
                type="email"
                className="form-control form-control-sm"
                placeholder="you@kobotap.com"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="d-flex justify-content-end gap-2">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setPreviewTemplate(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={sendingTest}>
                {sendingTest ? 'Sending...' : 'Send test'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* New Dashboard Banner Modal with Live Preview */}
      {bannerModalOpen && (
        <Modal title="New dashboard banner" open={bannerModalOpen} onClose={() => setBannerModalOpen(false)}>
          <form onSubmit={handleCreateBanner}>
            <div className="mb-3">
              <div className="comms-mock-label">Preview</div>
              <div
                className={`comms-banner-card ${
                  bannerSeverity === 'warning'
                    ? 'is-warning'
                    : bannerSeverity === 'maintenance'
                    ? 'is-maintenance'
                    : ''
                }`}
              >
                <div>
                  <strong>{bannerTitle.trim() || 'Banner headline'}</strong>
                  <span>{bannerMessage.trim() || 'Short notice displayed on customer dashboards.'}</span>
                </div>
                {bannerCtaLabel.trim() && bannerCtaURL.trim() && (
                  <span className="comms-banner-cta">{bannerCtaLabel.trim()}</span>
                )}
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="banner-title">Headline</label>
              <input
                id="banner-title"
                type="text"
                maxLength={160}
                className="form-control form-control-sm"
                placeholder="Scheduled payout maintenance"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="banner-message">Message</label>
              <textarea
                id="banner-message"
                className="form-control form-control-sm"
                rows={3}
                maxLength={2000}
                placeholder="Short notice shown on customer dashboards."
                value={bannerMessage}
                onChange={(e) => setBannerMessage(e.target.value)}
                required
              />
            </div>
            <div className="row g-2 mb-3">
              <div className="col-md-4">
                <label className="form-label" htmlFor="banner-audience">Audience</label>
                <select
                  id="banner-audience"
                  className="form-select form-select-sm"
                  value={bannerAudience}
                  onChange={(e) => setBannerAudience(e.target.value)}
                >
                  <option value="all_active">All active accounts</option>
                  <option value="verified">Verified accounts</option>
                  <option value="basic">Basic accounts</option>
                  <option value="business">Business accounts</option>
                  <option value="individual">Individual accounts</option>
                  <option value="us_equities">US equities traders</option>
                  <option value="ngn_payouts">Nigerian bank payout users</option>
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="banner-severity">Severity</label>
                <select
                  id="banner-severity"
                  className="form-select form-select-sm"
                  value={bannerSeverity}
                  onChange={(e) => setBannerSeverity(e.target.value as BannerItem['severity'])}
                >
                  <option value="info">Informational</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="warning">Urgent warning</option>
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="banner-status">Initial status</label>
                <select
                  id="banner-status"
                  className="form-select form-select-sm"
                  value={bannerInitialStatus}
                  onChange={(e) => setBannerInitialStatus(e.target.value as 'active' | 'scheduled')}
                >
                  <option value="active">Active now</option>
                  <option value="scheduled">Scheduled</option>
                </select>
              </div>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-md-6">
                <label className="form-label" htmlFor="banner-cta-label">Button label (optional)</label>
                <input
                  id="banner-cta-label"
                  type="text"
                  maxLength={48}
                  className="form-control form-control-sm"
                  placeholder="View status"
                  value={bannerCtaLabel}
                  onChange={(e) => setBannerCtaLabel(e.target.value)}
                />
              </div>
              <div className="col-md-6">
                <label className="form-label" htmlFor="banner-cta-url">Button link (optional)</label>
                <input
                  id="banner-cta-url"
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="https://kobotap.com/status"
                  value={bannerCtaURL}
                  onChange={(e) => setBannerCtaURL(e.target.value)}
                />
              </div>
            </div>
            <div className="d-flex justify-content-end gap-2">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setBannerModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingBanner}>
                {savingBanner ? 'Saving...' : bannerInitialStatus === 'active' ? 'Publish banner' : 'Schedule banner'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {notesTarget && (
        <InternalNotesDrawer
          isOpen={true}
          recordId={notesTarget.id}
          recordTitle={notesTarget.title}
          onClose={() => setNotesTarget(null)}
        />
      )}
    </div>
  );
}
