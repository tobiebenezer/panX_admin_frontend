'use client';

import React from 'react';
import { MoreActions, PageHeader } from '@/components/ui';
import { PortfolioConsole } from '@/components/admin/investments/PortfolioConsole';

export default function PortfolioConsolePage() {
  return (
    <div>
      <PageHeader
        title="Client portfolios preview"
      />

      <PortfolioConsole />
    </div>
  );
}
