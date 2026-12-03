import type { Reading } from '../types';

export function formatRelative(iso: string | null, now = Date.now()): string {
  if (!iso) return 'Never';
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 10) return 'Just now';
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function formatClock(iso: string | null): string {
  if (!iso) return '–';
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function formatReading(r: Reading | null | undefined, decimals = 1): string {
  if (!r || r.value === null) return '–';
  return r.value.toFixed(decimals);
}

/** Resting voltage of a 70 Ah AGM battery: about 12.8 V full, 12.5 V three quarters, 12.2 V half. */
export function batteryHealth(volts: number | null | undefined): { label: string; tone: 'good' | 'fair' | 'low' | 'unknown' } {
  if (volts == null) return { label: 'No reading', tone: 'unknown' };
  if (volts >= 12.5) return { label: 'Good', tone: 'good' };
  if (volts >= 12.2) return { label: 'Fair', tone: 'fair' };
  return { label: 'Low', tone: 'low' };
}

export function signalLabel(dbm: number | null | undefined): string {
  if (dbm == null) return '–';
  if (dbm >= -70) return 'Excellent';
  if (dbm >= -85) return 'Good';
  if (dbm >= -100) return 'Fair';
  return 'Weak';
}
