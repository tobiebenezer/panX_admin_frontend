export interface DateRange {
  from: string;
  to: string;
}

export type DatePreset = 'today' | '7d' | '30d' | '90d';

export const EMPTY_DATE_RANGE: DateRange = { from: '', to: '' };

export function hasDateRange(range: DateRange): boolean {
  return Boolean(range.from || range.to);
}

export function appendDateParams(params: URLSearchParams, range: DateRange): void {
  if (range.from) params.set('from', `${range.from}T00:00:00Z`);
  if (range.to) params.set('to', `${range.to}T23:59:59.999Z`);
}

function formatYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function presetRange(preset: DatePreset): DateRange {
  const end = new Date();
  const start = new Date(end.getTime());
  if (preset === '7d') start.setDate(start.getDate() - 6);
  else if (preset === '30d') start.setDate(start.getDate() - 29);
  else if (preset === '90d') start.setDate(start.getDate() - 89);
  return { from: formatYMD(start), to: formatYMD(end) };
}

function parseLocalDate(ymd: string): Date | null {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  return new Date(year, month, day, 0, 0, 0, 0);
}

export function parseFlexibleDate(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  const raw = String(value).trim();
  if (!raw || raw === '—' || raw === '-') return null;

  const lower = raw.toLowerCase();
  if (lower.startsWith('today')) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }
  if (lower.startsWith('yesterday')) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  }

  // Handle "2026-10-10 01:15 UTC"
  const utcSpace = raw.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)\s*UTC$/i);
  if (utcSpace) {
    const ts = Date.parse(`${utcSpace[1]}T${utcSpace[2]}Z`);
    return Number.isNaN(ts) ? null : ts;
  }

  // Handle bare "YYYY-MM-DD" as local calendar date to match date inputs/presets
  const localYmd = parseLocalDate(raw);
  if (localYmd) return localYmd.getTime();

  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? null : ts;
}

export function inDateRange(value: unknown, range: DateRange): boolean {
  if (!range.from && !range.to) return true;
  const ts = parseFlexibleDate(value);
  if (ts === null) return false;
  if (range.from) {
    const start = parseLocalDate(range.from);
    if (start && ts < start.getTime()) return false;
  }
  if (range.to) {
    const endDate = parseLocalDate(range.to);
    if (endDate) {
      endDate.setHours(23, 59, 59, 999);
      if (ts > endDate.getTime()) return false;
    }
  }
  return true;
}
