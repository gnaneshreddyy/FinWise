import { describe, expect, it } from 'vitest';
import { nowInTimeZone } from './userData.js';
import { toDateKey } from '../../core/finance/dates.js';

describe('nowInTimeZone', () => {
  // 20:00 UTC on 31 Oct is already 1 Nov, 01:30 in India.
  const instant = new Date(Date.UTC(2026, 9, 31, 20, 0));

  it('uses the caller timezone for calendar dates', () => {
    expect(toDateKey(nowInTimeZone('Asia/Kolkata', instant))).toBe('2026-11-01');
    expect(toDateKey(nowInTimeZone('America/New_York', instant))).toBe('2026-10-31');
  });

  it('falls back to India time for missing or invalid zones', () => {
    expect(toDateKey(nowInTimeZone(undefined, instant))).toBe('2026-11-01');
    expect(toDateKey(nowInTimeZone('Not/AZone', instant))).toBe('2026-11-01');
  });
});
