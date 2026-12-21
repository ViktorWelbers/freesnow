import { snowRatio, type DailySnow, type HourlyPoint, type ResortForecast } from './api';

/* ------------------------------------------------------------------ */
/* Bar colours                                                         */
/* ------------------------------------------------------------------ */

/**
 *   blue   snowfall under 15 cm
 *   orange 15 cm or more: in the snow day, or in the 24 hours before a morning
 *          of that day (a storm split across two days still makes a powder
 *          morning), as long as the day itself has at least 5 cm
 *   purple rain or mixed precip somewhere on the mountain
 * A day = previous night + day (18:00 → 18:00).
 */
export type BarColor = 'blue' | 'orange' | 'purple' | 'none';

export const BIG_DAY_CM = 15;
/** Below this a day draws as a flat line (traces are noise). */
const MIN_SNOW_CM = 0.5;

/** Minimum own snow for a day to be orange through the morning window. */
const BIG_DAY_OWN_MIN_CM = 5;

export function isBigDay(d: DailySnow): boolean {
  return d.snowCm >= BIG_DAY_CM || (d.morning24Cm >= BIG_DAY_CM && d.snowCm >= BIG_DAY_OWN_MIN_CM);
}

export function barColor(d: DailySnow): BarColor {
  const precip = d.snowCm >= MIN_SNOW_CM || d.rainMm >= 0.1;
  if (d.mixed && precip) return 'purple';
  if (isBigDay(d)) return 'orange';
  if (d.snowCm >= MIN_SNOW_CM) return 'blue';
  return 'none';
}

/** Colour of a multi-day total: purple if any day is purple, else orange if any day is, else blue. */
export function totalColor(days: DailySnow[]): BarColor {
  const cs = days.map(barColor);
  if (cs.includes('purple')) return 'purple';
  if (cs.includes('orange')) return 'orange';
  return days.reduce((a, d) => a + d.snowCm, 0) >= 0.5 ? 'blue' : 'none';
}

export const BAR_LABEL: Record<BarColor, string> = {
  blue: 'Snow',
  orange: 'Big day (15 cm+ in 24 h)',
  purple: 'Mixed / rain on the mountain',
  none: 'No snow',
};

/* ------------------------------------------------------------------ */
/* Windows: days 1–5, 6–10, 11–15                                     */
/* ------------------------------------------------------------------ */

export interface SnowWindow {
  key: 'w1' | 'w2' | 'w3';
  label: string;
  days: DailySnow[];
  newSnowCm: number;
  /** Likely range: model min–max near term, ensemble 10th–90th percentile long range. */
  rangeMinCm: number;
  rangeMaxCm: number;
  /** Range comes (partly) from the 51-member ensemble. */
  rangeFromEnsemble: boolean;
  color: BarColor;
}

export interface ResortSnow {
  /** Current modeled snow depth, cm. */
  baseDepthCm: number;
  windows: [SnowWindow, SnowWindow, SnowWindow];
}

const WINDOWS = [
  { key: 'w1' as const, label: 'Days 1–5', start: 0, end: 5 },
  { key: 'w2' as const, label: 'Days 6–10', start: 5, end: 10 },
  { key: 'w3' as const, label: 'Days 11–15', start: 10, end: 15 },
];

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

function windowRange(f: ResortForecast, start: number, end: number): [number, number, boolean] {
  const days = f.days.slice(start, end);
  const usesEns = f.ensMembers.length > 0 && days.some((d) => d.ensWeight > 0);
  if (!usesEns) return [sum(days, (d) => d.snowMinCm), sum(days, (d) => d.snowMaxCm), false];
  // Per member: its window total, mixed with the deterministic blend by each day's weight.
  const totals = f.ensMembers
    .map((m) => sum(days, (d) => d.ensWeight * (m[start + days.indexOf(d)] ?? 0) + (1 - d.ensWeight) * d.detSnowCm))
    .sort((a, b) => a - b);
  const p = (q: number) => totals[Math.min(totals.length - 1, Math.floor(q * totals.length))];
  return [p(0.1), p(0.9), true];
}

export function computeSnow(f: ResortForecast): ResortSnow {
  const windows = WINDOWS.map(({ key, label, start, end }) => {
    const days = f.days.slice(start, end);
    const [lo, hi, fromEns] = windowRange(f, start, end);
    return {
      key,
      label,
      days,
      newSnowCm: sum(days, (d) => d.snowCm),
      rangeMinCm: lo,
      rangeMaxCm: hi,
      rangeFromEnsemble: fromEns,
      color: totalColor(days),
    };
  });
  return { baseDepthCm: f.currentSnowDepthM * 100, windows: windows as ResortSnow['windows'] };
}

/* ------------------------------------------------------------------ */
/* Powder rating — Great / Good / Fair, three parts of the day        */
/* ------------------------------------------------------------------ */

/**
 * Powder rating for three parts of the day (first chair → morning, midday,
 * afternoon → last chair): Great / Good / Fair, from fresh snow overnight and
 * during the day, snow-to-liquid ratio, wind, temperature and recent snowfall.
 * Our own scoring — all knobs here.
 */
export const POWDER_CONFIG = {
  /** Fresh snow counted from this hour the evening before. */
  freshFromHour: 16,
  /** Score points from fresh snow (cm) at the time of each part. */
  freshPoints: [
    { cm: 25, pts: 3 },
    { cm: 15, pts: 2.5 },
    { cm: 8, pts: 2 },
    { cm: 3, pts: 1 },
  ],
  /** Snow in the 72 h before that keeps a soft base even with little new snow. */
  recentCm: 25,
  recentPts: 1,
  /** Light, dry snow bonus / dense snow penalty by snow-to-liquid ratio. */
  lightRatio: 13,
  denseRatio: 9,
  /** Wind (km/h, mean over the 6 h before) that packs or strips powder. */
  breezyKmh: 25,
  windyKmh: 40,
  /** Rain (mm) in the fresh-snow period that ruins it. */
  rainMm: 1,
  /** Temperature at the time that softens / crusts it. */
  warmC: 0,
  meltC: 2,
  excellentPts: 3,
  goodPts: 1.5,
} as const;

export type PowderRating = 'excellent' | 'good' | 'okay';
export const POWDER_LABEL: Record<PowderRating, string> = { excellent: 'Great', good: 'Good', okay: 'Fair' };

export interface PowderPart {
  label: 'Morning' | 'Midday' | 'Afternoon';
  rating: PowderRating;
  freshCm: number;
  why: string;
}

const PARTS = [
  { label: 'Morning' as const, hour: 10 },
  { label: 'Midday' as const, hour: 13 },
  { label: 'Afternoon' as const, hour: 16 },
];

/** Index of `YYYY-MM-DDTHH:00` in the (contiguous) hourly series, or -1. */
function hourIndex(hourly: HourlyPoint[], date: string, hour: number): number {
  if (!hourly.length) return -1;
  const t = `${date}T${String(hour).padStart(2, '0')}:00`;
  const i = Math.round((Date.parse(`${t}:00Z`) - Date.parse(`${hourly[0].time}:00Z`)) / 3_600_000);
  return i >= 0 && i < hourly.length && hourly[i].time === t ? i : -1;
}

function prevDay(iso: string): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

export function powderQuality(hourly: HourlyPoint[], date: string): PowderPart[] | null {
  const c = POWDER_CONFIG;
  const from = hourIndex(hourly, prevDay(date), c.freshFromHour);
  if (from < 0) return null;
  const parts: PowderPart[] = [];
  for (const { label, hour } of PARTS) {
    const to = hourIndex(hourly, date, hour);
    if (to < 0) return null;
    const fresh = hourly.slice(from, to + 1);
    const freshCm = sum(fresh, (x) => x.snowCm);
    const freshSwe = sum(fresh, (x) => x.sweMm);
    const rain = sum(fresh, (x) => x.rainMm);
    const recent = sum(hourly.slice(Math.max(0, from - 72), from), (x) => x.snowCm);
    const last6 = hourly.slice(Math.max(0, to - 5), to + 1);
    const wind = sum(last6, (x) => x.windKmh ?? 0) / last6.length;
    const temp = hourly[to].tempC ?? 0;
    const ratio = freshSwe > 0 ? (freshCm * 10) / freshSwe : snowRatio(temp);

    const why: string[] = [`${freshCm < 1 ? freshCm.toFixed(1) : Math.round(freshCm)} cm fresh`];
    let pts = c.freshPoints.find((p) => freshCm >= p.cm)?.pts ?? 0;
    if (recent >= c.recentCm && pts < c.recentPts) {
      pts = c.recentPts;
      why.push(`${Math.round(recent)} cm in prior 3 days`);
    }
    if (freshCm >= 3) {
      if (ratio >= c.lightRatio) {
        pts += 0.5;
        why.push(`light ${Math.round(ratio)}:1`);
      } else if (ratio < c.denseRatio) {
        pts -= 1;
        why.push(`dense ${Math.round(ratio)}:1`);
      }
    }
    if (wind > c.windyKmh) {
      pts -= 1;
      why.push(`windy ${Math.round(wind)} km/h`);
    } else if (wind > c.breezyKmh) {
      pts -= 0.5;
      why.push(`breezy ${Math.round(wind)} km/h`);
    }
    if (temp > c.warmC) {
      pts -= 0.5;
      why.push(`${Math.round(temp)}°`);
    }
    let rating: PowderRating = pts >= c.excellentPts ? 'excellent' : pts >= c.goodPts ? 'good' : 'okay';
    if (rain >= c.rainMm || temp > c.meltC) {
      rating = 'okay';
      why.push(rain >= c.rainMm ? `${rain.toFixed(1)} mm rain` : 'melting');
    }
    parts.push({ label, rating, freshCm, why: why.join(', ') });
  }
  return parts;
}

/** Best rating of the day (for compact displays). */
export function bestPowder(parts: PowderPart[] | null): PowderRating | null {
  if (!parts) return null;
  if (parts.some((p) => p.rating === 'excellent')) return 'excellent';
  if (parts.some((p) => p.rating === 'good')) return 'good';
  return 'okay';
}

/* ------------------------------------------------------------------ */
/* Storms: "Next snow: Sun 20 – Mon 21 · 11 cm"                        */
/* ------------------------------------------------------------------ */

export interface Storm {
  startIdx: number;
  endIdx: number;
  start: string;
  end: string;
  totalCm: number;
  color: BarColor;
}

/** A snowy day inside a storm. */
const STORM_DAY_CM = 1;
/** Storms smaller than this are ignored. */
const STORM_MIN_CM = 5;

/** All storms in the given days: runs of snowy days (one light day allowed inside a run). */
export function findStorms(days: DailySnow[]): Storm[] {
  const storms: Storm[] = [];
  let i = 0;
  while (i < days.length) {
    if (days[i].snowCm < STORM_DAY_CM) {
      i++;
      continue;
    }
    let j = i;
    while (
      j + 1 < days.length &&
      (days[j + 1].snowCm >= STORM_DAY_CM ||
        (j + 2 < days.length && days[j + 2].snowCm >= STORM_DAY_CM && days[j + 1].snowCm > 0))
    ) {
      j++;
    }
    const run = days.slice(i, j + 1);
    const totalCm = sum(run, (d) => d.snowCm);
    if (totalCm >= STORM_MIN_CM) {
      storms.push({ startIdx: i, endIdx: j, start: days[i].date, end: days[j].date, totalCm, color: totalColor(run) });
    }
    i = j + 1;
  }
  return storms;
}
