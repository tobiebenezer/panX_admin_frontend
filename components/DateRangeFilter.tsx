'use client';

import { DatePreset, DateRange, EMPTY_DATE_RANGE, hasDateRange, presetRange } from '@/lib/dateFilter';

interface DateRangeFilterProps {
  value: DateRange;
  onChange: (next: DateRange) => void;
  ariaLabel?: string;
  showPresets?: boolean;
  className?: string;
}

export function DateRangeFilter({
  value,
  onChange,
  ariaLabel = 'Filter by date range',
  showPresets = true,
  className = '',
}: DateRangeFilterProps) {
  const active = hasDateRange(value);

  const handlePreset = (raw: string) => {
    if (!raw) return;
    if (raw === 'all') {
      onChange(EMPTY_DATE_RANGE);
      return;
    }
    onChange(presetRange(raw as DatePreset));
  };

  return (
    <div className={`date-range-filter ${className}`.trim()} role="group" aria-label={ariaLabel}>
      {showPresets && (
        <select
          className="date-range-preset"
          aria-label="Date preset"
          value=""
          onChange={(e) => handlePreset(e.target.value)}
        >
          <option value="">Date range</option>
          <option value="today">Today</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          {active && <option value="all">All dates</option>}
        </select>
      )}
      <label className="date-range-field">
        <span>From</span>
        <input
          type="date"
          value={value.from}
          max={value.to || undefined}
          onChange={(e) => onChange({ ...value, from: e.target.value })}
        />
      </label>
      <label className="date-range-field">
        <span>To</span>
        <input
          type="date"
          value={value.to}
          min={value.from || undefined}
          onChange={(e) => onChange({ ...value, to: e.target.value })}
        />
      </label>
      {active && (
        <button
          type="button"
          className="date-range-clear"
          onClick={() => onChange(EMPTY_DATE_RANGE)}
        >
          Clear
        </button>
      )}
    </div>
  );
}
