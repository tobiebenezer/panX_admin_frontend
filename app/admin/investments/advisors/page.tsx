'use client';

import { PageHeader } from '@/components/ui';
import { StaffPortfolioManagement } from '@/components/admin/investments/StaffPortfolioManagement';

export default function StaffAdvisorsPage() {
  return (
    <div>
      <PageHeader
        title="Advisors preview"
      />

      <StaffPortfolioManagement />
    </div>
  );
}
