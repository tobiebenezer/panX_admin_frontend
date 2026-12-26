'use client';

import { PageHeader } from '@/components/ui';
import { UserPortfoliosAnalytics } from '@/components/admin/investments/UserPortfoliosAnalytics';

export default function UserPortfoliosPage() {
  return (
    <div>
      <PageHeader
        title="Analytics preview"
      />

      <UserPortfoliosAnalytics />
    </div>
  );
}
