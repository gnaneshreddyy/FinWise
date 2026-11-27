// Small robust-statistics toolkit. Medians and MAD are used instead of mean and
// standard deviation so one unusual payment does not distort "normal".

export const round2 = (value) => Math.round(value * 100) / 100;

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Linear-interpolated percentile, p in [0, 1].
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
}

// Median absolute deviation, scaled to be comparable with a standard deviation
// for normally distributed data.
export function mad(values) {
  if (values.length < 2) return 0;
  const center = median(values);
  return 1.4826 * median(values.map((value) => Math.abs(value - center)));
}

// How many "typical deviations" a value sits above the median. Falls back to a
// relative measure when the history is perfectly flat (MAD of zero).
export function robustZ(value, history) {
  const center = median(history);
  const spread = mad(history);
  if (center === null) return 0;
  if (spread > 0) return (value - center) / spread;
  if (center === 0) return value > 0 ? Infinity : 0;
  return ((value - center) / Math.abs(center)) * 10;
}

const DAY_MS = 86_400_000;

// Whole days between two "YYYY-MM-DD" keys, immune to DST because both are UTC midnights.
export function daysBetween(fromKey, toKey) {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / DAY_MS);
}

export function addDays(dateKey, days) {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
