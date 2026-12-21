import type { Resort } from './resorts';

const API_URL = 'https://api.open-meteo.com/v1/forecast';
const ENSEMBLE_URL = 'https://ensemble-api.open-meteo.com/v1/ensemble';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min
/** Bump when the cached shape changes so old entries are ignored. */
const CACHE_PREFIX = 'fos:v11:';
export const PAST_DAYS = 5;
const FORECAST_DAYS = 16;

/**
 * Deterministic models blended for the near term. Each model only counts on days it covers: ICON/UKMO/Météo-France
 * drop out after ~4–7 days, ECMWF and GFS carry days 11–15.
 */
export const MODELS = [
  { id: 'ecmwf_ifs025', name: 'ECMWF' },
  { id: 'gfs_seamless', name: 'GFS' },
  { id: 'icon_seamless', name: 'ICON' },
  { id: 'ukmo_seamless', name: 'UKMO' },
  { id: 'meteofrance_seamless', name: 'Météo-France' },
  { id: 'gem_seamless', name: 'GEM' },
] as const;

/** Ensemble used for the long range (51 members). */
const ENSEMBLE_MODEL = 'ecmwf_ifs025';

/**
 * Weight of the ensemble mean per forecast day (index 0 = today). Single
 * deterministic runs are noise two weeks out and only two of them reach that
 * far, so we fade to the 51-member ECMWF ensemble mean over days 8–11.
 */
export function ensembleWeight(dayIdx: number): number {
  if (dayIdx <= 6) return 0;
  if (dayIdx >= 10) return 1;
  return (dayIdx - 6) / 4; // day 8 → .25, 9 → .5, 10 → .75
}

/** A model must cover at least this many hours of a day to count for it. */
const MIN_HOURS_PER_DAY = 20;

/**
 * Snow level ≈ freezing level − 300 m. Hours with precipitation while the
 * snow level is above the resort base (or rain at the forecast point) count
 * as mixed precip somewhere on the mountain → purple.
 */
const SNOW_LEVEL_BELOW_FREEZING_M = 300;
/**
 * A day is purple when mixed-precip water is at least MIXED_DAY_MM and at
 * least MIXED_DAY_SHARE of the day's precipitation — so a big storm with a
 * brief rainy onset at the base stays orange instead of turning purple.
 */
const MIXED_DAY_MM = 0.5;
const MIXED_DAY_SHARE = 0.25;

export interface DailySnow {
  /**
   * YYYY-MM-DD. A "snow day" is the previous night + this day,
   * i.e. 18:00 the evening before → 18:00 on this date.
   */
  date: string;
  /** Blended new snow, cm (variable snow-to-liquid ratio, see snowRatio()). */
  snowCm: number;
  /** Deterministic-model mean only, cm (before the ensemble is mixed in). */
  detSnowCm: number;
  /** Low / high estimate, cm: model min/max near term, ensemble 10th/90th % long range. */
  snowMinCm: number;
  snowMaxCm: number;
  /** Blended snow water equivalent, mm. */
  sweMm: number;
  /** Blended rain at the forecast point, mm. */
  rainMm: number;
  /** Rain or mixed precip anywhere on the mountain (base → top) → purple. */
  mixed: boolean;
  /**
   * Most snow in any 24 hours ending between 06:00 and 12:00 on this date, cm:
   * what's fresh in the morning. A storm from Sunday noon to Monday morning
   * splits across two snow days, but Monday morning still has all of it.
   */
  morning24Cm: number;
  /** Blended min / max temperature at forecast elevation, °C. */
  tMinC: number;
  tMaxC: number;
  /** Snow-weighted mean wind speed while snowing, km/h (0 if no snow). */
  snowWindKmh: number;
  /** How many deterministic models covered this day. */
  models: number;
  /** 0 = deterministic blend only … 1 = ensemble mean only. */
  ensWeight: number;
  /* --- weather (best-match model, calendar day), may be null beyond range --- */
  weatherCode: number | null;
  windMaxKmh: number | null;
  gustMaxKmh: number | null;
  /** Dominant direction the wind blows FROM, degrees (0 = north). */
  windDirDeg: number | null;
  precipProb: number | null;
  sunshineH: number | null;
  /** Daytime (09–16 h) mean freezing level, m. */
  freezingLevelM: number | null;
}

export interface HourlyPoint {
  time: string;
  /** Blended snowfall this hour, cm. */
  snowCm: number;
  /** Blended snow water equivalent this hour, mm. */
  sweMm: number;
  rainMm: number;
  tempC: number | null;
  freezingLevelM: number | null;
  windKmh: number | null;
  gustKmh: number | null;
  weatherCode: number | null;
}

export interface ResortForecast {
  resortId: string;
  fetchedAt: number;
  /** Current modeled snow depth in meters. */
  currentSnowDepthM: number;
  current: { tempC: number | null; weatherCode: number | null; windKmh: number | null; isDay: boolean };
  /** The last PAST_DAYS snow days, oldest first. */
  pastDays: DailySnow[];
  /** Today onward (≈16 entries), index 0 = today. */
  days: DailySnow[];
  /** Hourly, from PAST_DAYS days ago 00:00 to the end of the forecast. */
  hourly: HourlyPoint[];
  /** Per-model daily snow (cm) aligned with `days`; null = model does not cover that day. */
  perModel: { id: string; name: string; days: (number | null)[] }[];
  /** Ensemble members' daily snow (cm), [member][day] aligned with `days`; empty if unavailable. */
  ensMembers: number[][];
  /** 12-hour periods from today 06:00: Day (06–18) then Night (18–06), ~30 entries. */
  periods: Period[];
}

export interface Period {
  /** Date the period starts on (a night belongs to the evening it starts). */
  date: string;
  night: boolean;
  /** Blended snowfall, cm, and its likely range (model spread / ensemble 10–90%). */
  snowCm: number;
  snowLoCm: number;
  snowHiCm: number;
  /** Snow-to-liquid ratio of the period's snow, null when there is none. */
  ratio: number | null;
  rainMm: number;
  /** Rain or mixed precip somewhere on the mountain. */
  mixed: boolean;
  /** Highest (day) / lowest (night) temperature at forecast elevation. */
  tempC: number | null;
  windKmh: number | null;
  gustKmh: number | null;
  weatherCode: number | null;
}

export class ForecastError extends Error {
  constructor(
    public readonly resortId: string,
    message: string,
  ) {
    super(message);
  }
}

/* ------------------------------------------------------------------ */
/* Snow-to-liquid ratio                                                */
/* ------------------------------------------------------------------ */

/**
 * Snow-to-liquid ratio (cm of snow per cm of water) from the air temperature
 * at the forecast elevation:
 *   T > −2 °C : 10 − (T + 2)          → 0 °C = 8:1 (wet, dense)
 *   T ≤ −2 °C : 10 + 0.75·(−2 − T)    → −5 °C ≈ 12:1, −10 °C = 16:1
 * clamped to 5…20. Calibrated down from a Kuchera-style curve (12:1 at −2 °C,
 * 20:1 at −10 °C), which ran 3–5 points high against observed alpine 12-hour
 * ratios. Open-Meteo itself uses a fixed 7:1.
 */
export function snowRatio(tempC: number): number {
  const r = tempC > -2 ? 10 - (tempC + 2) : 10 + 0.75 * (-2 - tempC);
  return Math.min(20, Math.max(5, r));
}

/** One weather code for a period: the worst precipitation if any fell, else the most common sky. */
function periodCode(codes: number[]): number | null {
  if (!codes.length) return null;
  const wet = codes.filter((c) => c >= 51);
  if (wet.length >= 2) return Math.max(...wet);
  const n = new Map<number, number>();
  for (const c of codes.filter((c) => c < 51)) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n.entries()].sort((x, y) => y[1] - x[1] || y[0] - x[0])[0]?.[0] ?? Math.max(...codes);
}

/** 12-hour period of an hourly timestamp: `${date}D` (06–18) or `${date}N` (18 → 06 next day). */
export function periodOf(time: string): string {
  const hr = Number(time.slice(11, 13));
  if (hr >= 6 && hr < 18) return `${time.slice(0, 10)}D`;
  if (hr >= 18) return `${time.slice(0, 10)}N`;
  return `${new Date(Date.parse(`${time.slice(0, 10)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)}N`;
}

/** Snow day of an hourly timestamp: 18:00 on D-1 … 17:59 on D → D. */
export function snowDayOf(time: string): string {
  return new Date(Date.parse(`${time}:00Z`) + 6 * 3_600_000).toISOString().slice(0, 10);
}

function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Cache                                                               */
/* ------------------------------------------------------------------ */

/** Key includes the point so moving a resort never serves stale data. */
function cacheKey(r: Resort): string {
  return `${CACHE_PREFIX}${r.id}:${r.lat},${r.lon},${r.forecastElevation},${r.baseElevation ?? ''}`;
}

function readCache(r: Resort, opts: { allowStale?: boolean } = {}): ResortForecast | null {
  try {
    const raw = localStorage.getItem(cacheKey(r));
    if (!raw) return null;
    const f = JSON.parse(raw) as ResortForecast;
    if (!opts.allowStale && Date.now() - f.fetchedAt > CACHE_TTL_MS) return null;
    if (!f.days?.length || !f.hourly?.length) return null;
    return f;
  } catch {
    return null;
  }
}

function writeCache(r: Resort, f: ResortForecast): void {
  try {
    // Drop older versions / points for this resort so storage doesn't grow.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && /^fos:(cache|v\d+):/.test(k) && k.split(':')[2] === r.id && k !== cacheKey(r)) {
        localStorage.removeItem(k);
      }
    }
    localStorage.setItem(cacheKey(r), JSON.stringify(f));
  } catch {
    // Quota exceeded or private mode — caching is best-effort.
  }
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

type Series = (number | null)[] | undefined;

interface ApiJson {
  error?: boolean;
  reason?: string;
  current?: Record<string, number | string | null>;
  hourly?: Record<string, Series> & { time: string[] };
  daily?: Record<string, Series> & { time: string[] };
}

/* Open-Meteo rejects bursts ("Too many concurrent requests"): run at most
   MAX_CONCURRENT requests at once and retry 429s with backoff. */
const MAX_CONCURRENT = 3;
let active = 0;
const waiting: (() => void)[] = [];

async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((res) => waiting.push(res));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(resort: Resort, url: string, params: Record<string, string>): Promise<ApiJson> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await limited(() => getJsonOnce(resort, url, params));
    } catch (e) {
      const retryable = e instanceof ForecastError && /concurrent|HTTP 429|HTTP 5\d\d/i.test(e.message);
      if (!retryable || attempt >= 3) throw e;
      await sleep(600 * 2 ** attempt);
    }
  }
}

async function getJsonOnce(resort: Resort, url: string, params: Record<string, string>): Promise<ApiJson> {
  const qs = new URLSearchParams({
    latitude: String(resort.lat),
    longitude: String(resort.lon),
    elevation: String(resort.forecastElevation),
    timezone: 'auto',
    ...params,
  });
  let res: Response;
  try {
    res = await fetch(`${url}?${qs}`);
  } catch (err) {
    throw new ForecastError(resort.id, `Network error: ${(err as Error).message}`);
  }
  if (!res.ok) {
    let reason = `HTTP ${res.status}`;
    try {
      reason = ((await res.json()) as ApiJson).reason ?? reason;
    } catch {
      /* keep status */
    }
    throw new ForecastError(resort.id, reason);
  }
  const json = (await res.json()) as ApiJson;
  if (json.error) throw new ForecastError(resort.id, json.reason ?? 'API error');
  return json;
}

/* ------------------------------------------------------------------ */
/* Fetch + blend                                                       */
/* ------------------------------------------------------------------ */

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const at = (s: Series, i: number): number | null => {
  const v = s?.[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

/** Snow (cm, variable ratio) and water (mm) for one hour of one model/member. */
/**
 * One model hour at the forecast point: snow (cm, water mm) and rain (mm).
 * Rain from a model whose own terrain sits far below the mountain often comes
 * with a sub-zero temperature at the real elevation (e.g. 0.3 mm "rain" at −3 °C
 * on Lech's slopes). At or below RAIN_MAX_C that water falls as snow there.
 */
const RAIN_MAX_C = 0;

function hourSnow(
  snowfallCm: number | null,
  tempC: number | null,
  rainMm: number | null = 0,
): { cm: number; swe: number; rain: number } | null {
  if (snowfallCm == null || tempC == null) return null;
  // Open-Meteo snowfall is cm at a fixed 7:1 → back to water, re-apply a real ratio.
  let swe = Math.max(0, snowfallCm) / 0.7;
  let rain = Math.max(0, rainMm ?? 0);
  if (rain > 0 && tempC <= RAIN_MAX_C) {
    swe += rain;
    rain = 0;
  }
  return { cm: (swe * snowRatio(tempC)) / 10, swe, rain };
}

/**
 * Fetch (or read from cache) the blended forecast for one resort. Offline or
 * on API errors, fall back to the last cached forecast however old it is —
 * the UI shows its age ("updated 3 h ago").
 */
export async function fetchForecast(resort: Resort, opts: { force?: boolean } = {}): Promise<ResortForecast> {
  if (!opts.force) {
    const cached = readCache(resort);
    if (cached) return cached;
  }
  try {
    return await fetchFresh(resort);
  } catch (e) {
    const stale = readCache(resort, { allowStale: true });
    if (stale) return stale;
    throw e;
  }
}

async function fetchFresh(resort: Resort): Promise<ResortForecast> {

  const [det, wx] = await Promise.all([
    getJson(resort, API_URL, {
      hourly: 'temperature_2m,snowfall,rain,wind_speed_10m',
      models: MODELS.map((m) => m.id).join(','),
      forecast_days: String(FORECAST_DAYS),
      past_days: String(PAST_DAYS + 1), // +1: the oldest snow day starts 18:00 the evening before
    }),
    getJson(resort, API_URL, {
      current: 'temperature_2m,weather_code,wind_speed_10m,is_day',
      hourly: 'temperature_2m,freezing_level_height,wind_speed_10m,wind_gusts_10m,weather_code,snow_depth',
      daily:
        'weather_code,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,precipitation_probability_max,sunshine_duration',
      forecast_days: String(FORECAST_DAYS),
      past_days: String(PAST_DAYS + 1),
    }),
  ]);

  const h = det.hourly;
  const wh = wx.hourly;
  const wd = wx.daily;
  if (!h?.time?.length || !wh?.time?.length || !wd?.time?.length) {
    throw new ForecastError(resort.id, 'Missing forecast data');
  }
  const today = typeof wx.current?.time === 'string' ? wx.current.time.slice(0, 10) : wd.time[PAST_DAYS];

  // Long range: ECMWF ensemble. Optional — the forecast still works without it.
  let ens: ApiJson['hourly'] | undefined;
  try {
    ens = (
      await getJson(resort, ENSEMBLE_URL, {
        hourly: 'snowfall,temperature_2m,rain',
        models: ENSEMBLE_MODEL,
        start_date: addDays(today, 6),
        end_date: addDays(today, FORECAST_DAYS - 1),
      })
    ).hourly;
  } catch {
    ens = undefined;
  }

  /* ---- snow days ---- */
  const dates: string[] = [];
  const hoursOf = new Map<string, number[]>();
  h.time.forEach((t, i) => {
    const d = snowDayOf(t);
    if (!hoursOf.has(d)) {
      hoursOf.set(d, []);
      dates.push(d);
    }
    hoursOf.get(d)!.push(i);
  });
  const dayIdx = (d: string) => Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000);
  const wxIdx = new Map(wh.time.map((t, i) => [t, i]));

  /* ---- deterministic models: per hour and per snow day ---- */
  interface ModelDay {
    snowCm: number;
    sweMm: number;
    rainMm: number;
    tMin: number;
    tMax: number;
  }
  const perModelHour = MODELS.map(({ id }) => {
    const snow = h[`snowfall_${id}`];
    const temp = h[`temperature_2m_${id}`];
    const rain = h[`rain_${id}`];
    return h.time.map((_, i) => {
      const s = hourSnow(at(snow, i), at(temp, i), at(rain, i));
      return s ? { ...s, temp: at(temp, i)! } : null;
    });
  });
  const perModelDay: (ModelDay | null)[][] = perModelHour.map((hours) =>
    dates.map((d) => {
      const idx = hoursOf.get(d)!;
      const got = idx.map((i) => hours[i]).filter((x) => x !== null);
      if (got.length < MIN_HOURS_PER_DAY) return null;
      return {
        snowCm: got.reduce((a, x) => a + x.cm, 0),
        sweMm: got.reduce((a, x) => a + x.swe, 0),
        rainMm: got.reduce((a, x) => a + x.rain, 0),
        tMin: Math.min(...got.map((x) => x.temp)),
        tMax: Math.max(...got.map((x) => x.temp)),
      };
    }),
  );

  /* ---- ensemble: per hour mean, per member per snow day ---- */
  const ensHour = new Map<string, { cm: number; swe: number; rain: number }>();
  const ensMemberDay = new Map<string, number[]>(); // date → per-member snow cm
  const ensMemberPeriod = new Map<string, number[]>(); // period key → sorted per-member snow cm
  if (ens?.time?.length) {
    const members = Object.keys(ens).filter((k) => /^snowfall(_member\d+)?$/.test(k));
    const memberDay: Map<string, number>[] = members.map(() => new Map());
    const memberDayHours: Map<string, number>[] = members.map(() => new Map());
    const memberPer: Map<string, number>[] = members.map(() => new Map());
    const memberPerHours: Map<string, number>[] = members.map(() => new Map());
    ens.time.forEach((t, i) => {
      let cm = 0;
      let swe = 0;
      let rain = 0;
      let n = 0;
      members.forEach((key, m) => {
        const sfx = key.slice('snowfall'.length);
        const s = hourSnow(at(ens![key], i), at(ens![`temperature_2m${sfx}`], i), at(ens![`rain${sfx}`], i));
        if (!s) return;
        n++;
        cm += s.cm;
        swe += s.swe;
        rain += s.rain;
        const d = snowDayOf(t);
        memberDay[m].set(d, (memberDay[m].get(d) ?? 0) + s.cm);
        memberDayHours[m].set(d, (memberDayHours[m].get(d) ?? 0) + 1);
        const pk = periodOf(t);
        memberPer[m].set(pk, (memberPer[m].get(pk) ?? 0) + s.cm);
        memberPerHours[m].set(pk, (memberPerHours[m].get(pk) ?? 0) + 1);
      });
      if (n) ensHour.set(t, { cm: cm / n, swe: swe / n, rain: rain / n });
    });
    for (const d of dates) {
      const vals = memberDay
        .map((md, m) => ((memberDayHours[m].get(d) ?? 0) >= MIN_HOURS_PER_DAY ? md.get(d)! : null))
        .filter((v): v is number => v != null);
      if (vals.length >= members.length / 2) ensMemberDay.set(d, vals);
    }
    const pkeys = new Set(memberPer.flatMap((mp) => [...mp.keys()]));
    for (const pk of pkeys) {
      const vals = memberPer
        .map((mp, m) => ((memberPerHours[m].get(pk) ?? 0) >= 10 ? mp.get(pk)! : null))
        .filter((v): v is number => v != null);
      if (vals.length >= members.length / 2) ensMemberPeriod.set(pk, vals.sort((a, b) => a - b));
    }
  }

  /* ---- deterministic mean per hour ---- */
  const detHour = h.time.map((_, i) => {
    const vals = perModelHour.map((m) => m[i]).filter((x) => x !== null);
    return vals.length
      ? { cm: mean(vals.map((v) => v.cm)), swe: mean(vals.map((v) => v.swe)), rain: mean(vals.map((v) => v.rain)) }
      : { cm: 0, swe: 0, rain: 0 };
  });

  /*
   * Long range: the ensemble MEAN smears timing (51 members put the storm on
   * different days → 6 cm every day, and any member's rain turns every day
   * purple). So timing and rain come from the deterministic models, and the
   * ensemble only rescales the amount: one factor r = blended / deterministic
   * total over the weighted days, applied with each day's weight.
   */
  const weightOf = (d: string) => (ensMemberDay.has(d) ? ensembleWeight(dayIdx(d)) : 0);
  let ensScale: number | null = null;
  {
    let detTot = 0;
    let blendTot = 0;
    for (const d of dates) {
      const w = weightOf(d);
      if (w <= 0) continue;
      const det = hoursOf.get(d)!.reduce((a, i) => a + detHour[i].cm, 0);
      detTot += det;
      blendTot += (1 - w) * det + w * mean(ensMemberDay.get(d)!);
    }
    if (detTot >= 1) ensScale = Math.min(2, Math.max(0.3, blendTot / detTot));
  }

  /* ---- blended hourly series (whole range) ---- */
  const hourly: HourlyPoint[] = h.time.map((t, i) => {
    const det = detHour[i];
    const d = snowDayOf(t);
    const w = weightOf(d);
    const e = ensHour.get(t);
    // Scale the deterministic timing; fall back to the ensemble mean if the models are dry.
    const useScale = ensScale != null || !e;
    const s = (1 - w) + w * (ensScale ?? 1);
    const wi = wxIdx.get(t);
    return {
      time: t,
      snowCm: useScale ? det.cm * s : (1 - w) * det.cm + w * e!.cm,
      sweMm: useScale ? det.swe * s : (1 - w) * det.swe + w * e!.swe,
      rainMm: det.rain,
      tempC: wi != null ? at(wh.temperature_2m, wi) : null,
      freezingLevelM: wi != null ? at(wh.freezing_level_height, wi) : null,
      windKmh: wi != null ? at(wh.wind_speed_10m, wi) : null,
      gustKmh: wi != null ? at(wh.wind_gusts_10m, wi) : null,
      weatherCode: wi != null ? at(wh.weather_code, wi) : null,
    };
  });

  /* ---- daily ---- */
  const base = resort.baseElevation ?? resort.forecastElevation - 700;
  /*
   * Snow level = freezing level − 300 m. Open-Meteo's freezing level comes from
   * the model's coarse terrain while the temperature is corrected to the real
   * forecast elevation, so they can disagree by 300 m+ (−3 °C at 1,950 m but a
   * 1,740 m freezing level). Take the lower of the model value and the one the
   * point's own temperature implies (standard lapse rate 6.5 °C/km).
   */
  const snowLevelOf = (x: HourlyPoint): number | null => {
    const fromTemp = x.tempC != null ? resort.forecastElevation + x.tempC / 0.0065 : null;
    const fl =
      x.freezingLevelM != null && fromTemp != null ? Math.min(x.freezingLevelM, fromTemp) : (x.freezingLevelM ?? fromTemp);
    return fl != null ? fl - SNOW_LEVEL_BELOW_FREEZING_M : null;
  };
  const isMixed = (hs: HourlyPoint[]): boolean => {
    let mixedMm = 0;
    let precipMm = 0;
    for (const x of hs) {
      const precip = x.sweMm + x.rainMm;
      precipMm += precip;
      if (precip < 0.1) continue;
      const snowLevel = snowLevelOf(x);
      if (x.rainMm >= 0.1 || (snowLevel != null && snowLevel > base)) mixedMm += precip;
    }
    return mixedMm >= MIXED_DAY_MM && mixedMm >= MIXED_DAY_SHARE * precipMm;
  };
  const wdIndex = new Map(wd.time.map((d, i) => [d, i]));
  const freezingByDay = new Map<string, number>();
  {
    const acc = new Map<string, number[]>();
    wh.time.forEach((t, i) => {
      const hr = Number(t.slice(11, 13));
      const v = at(wh.freezing_level_height, i);
      if (hr >= 9 && hr <= 16 && v != null) {
        const d = t.slice(0, 10);
        if (!acc.has(d)) acc.set(d, []);
        acc.get(d)!.push(v);
      }
    });
    acc.forEach((v, d) => freezingByDay.set(d, mean(v)));
  }

  // Rolling 24-hour snowfall, by the hour that ends the window.
  const prefix = [0];
  for (const x of hourly) prefix.push(prefix[prefix.length - 1] + x.snowCm);
  const morning24 = new Map<string, number>();
  hourly.forEach((x, i) => {
    const hr = Number(x.time.slice(11, 13));
    if (hr < 6 || hr > 12 || i < 23) return;
    const d = x.time.slice(0, 10);
    const v = prefix[i + 1] - prefix[i - 23];
    if (v > (morning24.get(d) ?? 0)) morning24.set(d, v);
  });

  const allDays: DailySnow[] = [];
  for (let k = 0; k < dates.length; k++) {
    const d = dates[k];
    const ds = perModelDay.map((m) => m[k]).filter((x): x is ModelDay => x !== null);
    if (!ds.length) continue;
    const idx = hoursOf.get(d)!;
    const hs = idx.map((i) => hourly[i]);
    const snowCm = hs.reduce((a, x) => a + x.snowCm, 0);
    const members = ensMemberDay.get(d);
    const w = members ? ensembleWeight(dayIdx(d)) : 0;
    const detSnowCm = mean(ds.map((x) => x.snowCm));
    let lo = Math.min(...ds.map((x) => x.snowCm));
    let hi = Math.max(...ds.map((x) => x.snowCm));
    if (members && w > 0) {
      const sorted = [...members].sort((a, b) => a - b);
      lo = (1 - w) * lo + w * pct(sorted, 0.1);
      hi = (1 - w) * hi + w * pct(sorted, 0.9);
    }
    const mixed = isMixed(hs);
    let windSnow = 0;
    for (const x of hs) windSnow += (x.windKmh ?? 0) * x.snowCm;
    const wi = wdIndex.get(d);
    const sun = wi != null ? at(wd.sunshine_duration, wi) : null;
    allDays.push({
      date: d,
      snowCm,
      detSnowCm,
      snowMinCm: Math.min(lo, snowCm),
      snowMaxCm: Math.max(hi, snowCm),
      sweMm: hs.reduce((a, x) => a + x.sweMm, 0),
      rainMm: hs.reduce((a, x) => a + x.rainMm, 0),
      mixed,
      morning24Cm: morning24.get(d) ?? snowCm,
      tMinC: mean(ds.map((x) => x.tMin)),
      tMaxC: mean(ds.map((x) => x.tMax)),
      snowWindKmh: snowCm > 0 ? windSnow / snowCm : 0,
      models: ds.length,
      ensWeight: w,
      weatherCode: wi != null ? at(wd.weather_code, wi) : null,
      windMaxKmh: wi != null ? at(wd.wind_speed_10m_max, wi) : null,
      gustMaxKmh: wi != null ? at(wd.wind_gusts_10m_max, wi) : null,
      windDirDeg: wi != null ? at(wd.wind_direction_10m_dominant, wi) : null,
      precipProb: wi != null ? at(wd.precipitation_probability_max, wi) : null,
      sunshineH: sun != null ? sun / 3600 : null,
      freezingLevelM: freezingByDay.get(d) ?? null,
    });
  }
  const todayIdx = allDays.findIndex((x) => x.date === today);
  const pastDays = todayIdx > 0 ? allDays.slice(Math.max(0, todayIdx - PAST_DAYS), todayIdx) : [];
  const days = (todayIdx >= 0 ? allDays.slice(todayIdx) : allDays).slice(0, FORECAST_DAYS);

  /* ---- per-model & ensemble daily snow, aligned with `days` ---- */
  const dateK = new Map(dates.map((d, k) => [d, k]));
  const perModel = MODELS.map((m, mi) => ({
    id: m.id,
    name: m.name,
    days: days.map((x) => perModelDay[mi][dateK.get(x.date)!]?.snowCm ?? null),
  }));
  const nMembers = Math.max(0, ...[...ensMemberDay.values()].map((v) => v.length));
  const ensMembers: number[][] = Array.from({ length: nMembers }, (_, m) =>
    days.map((x) => ensMemberDay.get(x.date)?.[m] ?? 0),
  );

  /* ---- current ---- */
  const c = wx.current ?? {};
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const nowIdx = typeof c.time === 'string' ? (wxIdx.get(c.time.slice(0, 13) + ':00') ?? 0) : 0;
  const depth = at(wh.snow_depth, nowIdx) ?? 0;

  // Keep hourly from the first past day 00:00 (enough for past powder quality).
  const firstKept = h.time.findIndex((t) => t.slice(0, 10) >= (pastDays[0]?.date ?? today));
  /* ---- 12-hour periods (today 06:00 → end of the 15 forecast days) ---- */
  const periods: Period[] = [];
  {
    const hoursOfPer = new Map<string, number[]>();
    const order: string[] = [];
    h.time.forEach((t, i) => {
      if (t < `${today}T06:00`) return;
      const pk = periodOf(t);
      if (!hoursOfPer.has(pk)) {
        hoursOfPer.set(pk, []);
        order.push(pk);
      }
      hoursOfPer.get(pk)!.push(i);
    });
    const lastDate = days[Math.min(14, days.length - 1)]?.date ?? today;
    for (const pk of order) {
      const date = pk.slice(0, 10);
      if (date > lastDate) break;
      const idx = hoursOfPer.get(pk)!;
      if (idx.length < 10) continue;
      const hs = idx.map((i) => hourly[i]);
      const snowCm = hs.reduce((a, x) => a + x.snowCm, 0);
      const swe = hs.reduce((a, x) => a + x.sweMm, 0);
      // Range: per-model period totals near term; ensemble 10–90% where it's weighted in.
      const modelTotals = perModelHour
        .map((mh) => {
          const got = idx.map((i) => mh[i]);
          return got.every((x) => x !== null) ? got.reduce((a, x) => a + x!.cm, 0) : null;
        })
        .filter((v): v is number => v != null);
      // Half the model spread around the blend (one dry model shouldn't drag the low end to 0).
      let lo = modelTotals.length ? snowCm - 0.5 * (snowCm - Math.min(...modelTotals)) : snowCm;
      let hi = modelTotals.length ? snowCm + 0.5 * (Math.max(...modelTotals) - snowCm) : snowCm;
      const w = weightOf(snowDayOf(h.time[idx[0]]));
      const em = ensMemberPeriod.get(pk);
      if (em && w > 0) {
        lo = (1 - w) * lo + w * pct(em, 0.25);
        hi = (1 - w) * hi + w * pct(em, 0.75);
      }
      const night = pk.endsWith('N');
      const temps = hs.map((x) => x.tempC).filter((v): v is number => v != null);
      const winds = hs.map((x) => x.windKmh).filter((v): v is number => v != null);
      const gusts = hs.map((x) => x.gustKmh).filter((v): v is number => v != null);
      const codes = hs.map((x) => x.weatherCode).filter((v): v is number => v != null);
      periods.push({
        date,
        night,
        snowCm,
        snowLoCm: Math.min(lo, snowCm),
        snowHiCm: Math.max(hi, snowCm),
        ratio: swe > 0.1 && snowCm >= 0.1 ? (snowCm * 10) / swe : null,
        rainMm: hs.reduce((a, x) => a + x.rainMm, 0),
        mixed: isMixed(hs),
        tempC: temps.length ? (night ? Math.min(...temps) : Math.max(...temps)) : null,
        windKmh: winds.length ? Math.max(...winds) : null,
        gustKmh: gusts.length ? Math.max(...gusts) : null,
        weatherCode: periodCode(codes),
      });
    }
  }

  const forecast: ResortForecast = {
    resortId: resort.id,
    fetchedAt: Date.now(),
    currentSnowDepthM: depth,
    current: {
      tempC: num(c.temperature_2m),
      weatherCode: num(c.weather_code),
      windKmh: num(c.wind_speed_10m),
      isDay: c.is_day !== 0,
    },
    pastDays,
    days,
    hourly: hourly.slice(Math.max(0, firstKept - 6)).map((x) => ({
      ...x,
      snowCm: round(x.snowCm),
      sweMm: round(x.sweMm),
      rainMm: round(x.rainMm),
    })),
    perModel,
    ensMembers: ensMembers.map((row) => row.map(round)),
    periods: periods.map((x) => ({ ...x, snowCm: round(x.snowCm), snowLoCm: round(x.snowLoCm), snowHiCm: round(x.snowHiCm) })),
  };
  writeCache(resort, forecast);
  return forecast;
}

const round = (v: number) => Math.round(v * 100) / 100;

/* ------------------------------------------------------------------ */
/* Geocoding (Explore)                                                 */
/* ------------------------------------------------------------------ */

export interface Place {
  id: number;
  name: string;
  lat: number;
  lon: number;
  elevation: number;
  country: string;
  countryCode: string;
  region: string;
}

/** Well-known ski areas whose name isn't the name of their town. */
const RESORT_ALIASES: Record<string, string> = {
  'jackson hole': 'Teton Village',
  'palisades tahoe': 'Olympic Valley',
  'squaw valley': 'Olympic Valley',
  'alpine meadows': 'Olympic Valley',
  mammoth: 'Mammoth Lakes',
  'mammoth mountain': 'Mammoth Lakes',
  'grand targhee': 'Alta',
  'alta ski area': 'Alta',
  'snowbird ski': 'Snowbird',
  'deer valley': 'Park City',
  'whistler blackcomb': 'Whistler',
  'kicking horse': 'Golden',
  'lake louise ski': 'Lake Louise',
  'sun peaks': 'Sun Peaks',
  'les 3 vallees': 'Courchevel',
  'trois vallees': 'Courchevel',
  'paradiski': 'Les Arcs',
  'portes du soleil': 'Avoriaz',
  'sella ronda': 'Selva di Val Gardena',
  'dolomiti superski': 'Selva di Val Gardena',
  'skiwelt': 'Ellmau',
  'ski arlberg': 'Saint Anton',
  'st anton': 'Saint Anton',
  'st anton am arlberg': 'Saint Anton',
  'sankt anton am arlberg': 'Saint Anton',
  cervinia: 'Breuil-Cervinia',
};

/** Countries with real ski areas: a small ranking nudge for ambiguous names. */
const SKI_COUNTRIES = new Set(
  'US CA CH AT FR IT DE NO SE FI JP AD ES SI CZ PL SK NZ CL AR AU GB BG RO LI IS KR AM GE TR GR'.split(' '),
);

const fold = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.'’]/g, '')
    .trim();

interface GeoResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  country?: string;
  country_code?: string;
  admin1?: string;
  feature_code?: string;
}

async function geocodeOnce(name: string): Promise<GeoResult[]> {
  const qs = new URLSearchParams({ name, count: '100', language: 'en', format: 'json' });
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${qs}`);
  if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
  return ((await res.json()) as { results?: GeoResult[] }).results ?? [];
}

/** The geocoder chokes on dots ("St. Anton" → nothing) and spells "St" variously. */
async function geocode(name: string): Promise<GeoResult[]> {
  const clean = name.replace(/\./g, '').replace(/\s+/g, ' ').trim();
  const variants = [clean];
  if (/^st\b/i.test(clean)) variants.push(clean.replace(/^st\b/i, 'Saint'), clean.replace(/^st\b/i, 'Sankt'), clean.replace(/^st\b/i, 'San'));
  // Try every spelling and merge: "St. Moritz" is only found as "Sankt Moritz",
  // while "Saint Moritz" finds a town in Mexico.
  const seen = new Map<number, GeoResult>();
  for (const v of variants) for (const r of await geocodeOnce(v)) if (!seen.has(r.id)) seen.set(r.id, r);
  return [...seen.values()];
}

/**
 * Place search tuned for ski areas. The geocoder ranks by population, so tiny
 * mountain towns (Alta, Utah: ~400 people) sink below bigger namesakes. We take
 * 100 results and re-rank: exact name first, then elevation, with a nudge for
 * countries that have ski areas. "Alta, Utah" / "Alta Utah" narrow by state or
 * country, and a few famous resorts map to their town (Jackson Hole → Teton Village).
 */
export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  const parts = q.split(',').map((x) => x.trim()).filter(Boolean);
  let name = parts[0] ?? q;
  let qualifier = parts.slice(1).join(' ');
  const alias = RESORT_ALIASES[fold(name)];

  let results = alias ? await geocode(alias) : [];
  if (!results.length) results = await geocode(name);
  // "Alta Utah": no hits for the whole phrase → try the last word(s) as a qualifier.
  if (!qualifier && !alias) {
    const words = name.split(/\s+/);
    const exact = results.some((r) => fold(r.name) === fold(name));
    if (!exact && words.length > 1) {
      for (let k = 1; k < words.length && k <= 2; k++) {
        const head = words.slice(0, -k).join(' ');
        const tail = words.slice(-k).join(' ');
        const more = await geocode(head);
        const matches = more.filter((r) => [r.admin1, r.country, r.country_code].some((v) => v && fold(v).includes(fold(tail))));
        if (matches.length) {
          name = head;
          qualifier = tail;
          results = more;
          break;
        }
      }
    }
  }
  if (qualifier) {
    const fq = fold(qualifier);
    const narrowed = results.filter((r) => [r.admin1, r.country, r.country_code].some((v) => v && fold(v).includes(fq)));
    if (narrowed.length) results = narrowed;
  }

  const target = fold(alias && results.some((r) => fold(r.name) === fold(alias)) ? alias : name).replace(/^(st|saint|sankt|san) /, '');
  // Name match matters most; among same-named places the higher (mountain) one
  // wins, capped so a 4,000 m peak doesn't beat a 1,400 m ski village; towns
  // rank above peaks and passes, airports last.
  const score = (r: GeoResult) => {
    const n = fold(r.name).replace(/^(st|saint|sankt|san) /, '');
    return (
      (n === target ? 3000 : n.startsWith(target) ? 0 : -1000) +
      0.6 * Math.min(r.elevation ?? 0, 2500) +
      (SKI_COUNTRIES.has(r.country_code ?? '') ? 800 : 0) -
      (r.feature_code && !r.feature_code.startsWith('PPL') ? 700 : 0) -
      (r.feature_code === 'AIRP' ? 2000 : 0)
    );
  };
  return results
    .map((r) => ({ r, s: score(r) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 12)
    .map(({ r }) => ({
      id: r.id,
      name: r.name,
      lat: r.latitude,
      lon: r.longitude,
      elevation: r.elevation ?? 0,
      country: r.country ?? '',
      countryCode: r.country_code ?? '',
      region: r.admin1 ?? '',
    }));
}

/**
 * Forecast elevation suggestion from the terrain around a place: sample the
 * elevation on rings 2, 4 and 6 km out, take the high terrain (90th
 * percentile) and go 60% of the way from the village up to it. "Village + 500 m"
 * fails in deep valleys (Chamonix: village 1,035 m, ski terrain 1,900–3,300 m).
 */
export async function suggestForecastElevation(lat: number, lon: number, villageM: number): Promise<{ elevation: number; highM: number } | null> {
  const lats: number[] = [];
  const lons: number[] = [];
  for (const km of [2, 4, 6]) {
    for (let b = 0; b < 360; b += 30) {
      const rad = (b * Math.PI) / 180;
      lats.push(lat + (km / 111.32) * Math.cos(rad));
      lons.push(lon + (km / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.sin(rad));
    }
  }
  try {
    const qs = `latitude=${lats.map((v) => v.toFixed(4)).join(',')}&longitude=${lons.map((v) => v.toFixed(4)).join(',')}`;
    const res = await fetch(`https://api.open-meteo.com/v1/elevation?${qs}`);
    if (!res.ok) return null;
    const els = ((await res.json()) as { elevation: number[] }).elevation.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    if (!els.length) return null;
    const high = els[Math.floor(0.9 * (els.length - 1))];
    const mid = villageM + 0.6 * Math.max(0, high - villageM);
    const elevation = Math.round(Math.min(3000, Math.max(villageM + 300, mid)) / 50) * 50;
    return { elevation, highM: Math.round(high) };
  } catch {
    return null;
  }
}
