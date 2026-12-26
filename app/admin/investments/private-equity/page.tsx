'use client';

import { PageHeader } from '@/components/ui';
import { PrivateEquityManagement } from '@/components/admin/investments/PrivateEquityManagement';

export default function PrivateEquityPage() {
  return (
    <div>
      <PageHeader
        title="Private equity preview"
      />

      <PrivateEquityManagement />
    </div>
  );
}
