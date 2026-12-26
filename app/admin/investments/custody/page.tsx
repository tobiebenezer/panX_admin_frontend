'use client';

import { PageHeader } from '@/components/ui';
import { CustodyPreview } from '@/components/admin/investments/CustodyPreview';

export default function CustodyAndOrdersPage() {
  return (
    <div>
      <PageHeader
        title="Custody preview"
      />

      <CustodyPreview />
    </div>
  );
}
