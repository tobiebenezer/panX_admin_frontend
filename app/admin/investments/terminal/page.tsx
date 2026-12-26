'use client';

import { PageHeader } from '@/components/ui';
import { TraderTerminal } from '@/components/admin/investments/TraderTerminal';

export default function TraderTerminalPage() {
  return (
    <div>
      <PageHeader
        title="Trading terminal preview"
      />

      <TraderTerminal />
    </div>
  );
}
