/*
 * Avalanche danger from the European avalanche warning services (EAWS).
 *
 * All Alpine services publish to one place, in the CAAMLv6 standard:
 *   - micro-regions (polygons):  regions.avalanches.org/micro-regions/<file>_micro-regions.geojson.json
 *   - max danger per micro-region, one small file for all of Europe:
 *       static.avalanche.report/eaws_bulletins/<date>/<date>.ratings.json
 *     keys: "<id>", "<id>:am|pm", "<id>:high|low", "<id>:high:am" … → level 0–5
 *   - full bulletins per service: static.avalanche.report/eaws_bulletins/<date>/<date>-<service>.json
 *     (Switzerland straight from the SLF API, which is much smaller).
 * A bulletin is valid 17:00 the day before → 17:00 on <date>.
 *
 * A resort is mapped to its micro-region once (built-ins are hard-coded; any
 * other place by point-in-polygon against its country's region files, using the
 * state/province first, e.g. Vorarlberg → AT-08, Tirol → AT-07) and cached.
 */
import type { Resort } from './resorts';

export type DangerLevel = 0 | 1 | 2 | 3 | 4 | 5;

export const DANGER_LABEL: Record<DangerLevel, string> = {
  0: 'No rating',
  1: 'Low',
  2: 'Moderate',
  3: 'Considerable',
  4: 'High',
  5: 'Very high',
};

export interface DayDanger {
  /** Bulletin date (valid until 17:00 that day). */
  date: string;
  max: DangerLevel;
  /** Above / below the bulletin's elevation boundary, when it differs. */
  high: DangerLevel;
  low: DangerLevel;
  /** Morning / afternoon, when the bulletin has a daytime cycle (spring). */
  am: DangerLevel;
  pm: DangerLevel;
}

export interface AvyProblem {
  type: string;
  aspects: string[];
  /** "above 2,200 m", "below treeline", "all elevations" */
  elevation: string;
  period: 'all_day' | 'earlier' | 'later';
  /** The service's own description of this problem (SLF has one; others usually don't). */
  comment: string;
}

export interface AvyBulletin {
  validFrom: string;
  validTo: string;
  published: string;
  /** Per elevation band: level + band text. */
  /** Per elevation band (and morning/afternoon when they differ), with affected aspects if given. */
  bands: { level: DangerLevel; elevation: string; aspects: string[]; period: AvyProblem['period'] }[];
  /** Language of the texts (Météo-France publishes French only). */
  lang: string;
  problems: AvyProblem[];
  highlights: string;
  /** Danger description: where and how avalanches can release. */
  activity: string;
  /** Snowpack description. */
  snowpack: string;
  tendency: string;
}

export interface AvyInfo {
  regionId: string;
  /** Bulletin that applies "now": today's until 17:00, then tomorrow's. */
  current: DayDanger | null;
  today: DayDanger | null;
  tomorrow: DayDanger | null;
  bulletin: AvyBulletin | null;
  officialUrl: string;
}

/** Micro-regions of the built-in resorts (checked by point-in-polygon). */
const BUILTIN_REGION: Record<string, string> = {
  sonnenkopf: 'AT-08-04',
  wildhaus: 'CH-3222',
  pizol: 'CH-3224',
  engelberg: 'CH-2122',
  'ski-arlberg': 'AT-07-10',
};

/** Region files per country; services that split by state are listed with their state names. */
const COUNTRY_FILES: Record<string, { file: string; admin1?: string[] }[]> = {
  AT: [
    { file: 'AT-02', admin1: ['kärnten', 'carinthia'] },
    { file: 'AT-03', admin1: ['niederösterreich', 'lower austria'] },
    { file: 'AT-04', admin1: ['oberösterreich', 'upper austria'] },
    { file: 'AT-05', admin1: ['salzburg'] },
    { file: 'AT-06', admin1: ['steiermark', 'styria'] },
    { file: 'AT-07', admin1: ['tirol', 'tyrol'] },
    { file: 'AT-08', admin1: ['vorarlberg'] },
  ],
  IT: [
    { file: 'IT-32-BZ', admin1: ['trentino', 'alto adige', 'south tyrol', 'südtirol'] },
    { file: 'IT-32-TN', admin1: ['trentino'] },
    { file: 'IT-21', admin1: ['piedmont', 'piemonte'] },
    { file: 'IT-23', admin1: ['aosta', 'valle d'] },
    { file: 'IT-25', admin1: ['lombardy', 'lombardia'] },
    { file: 'IT-34', admin1: ['veneto'] },
    { file: 'IT-36', admin1: ['friuli'] },
    { file: 'IT-57' },
  ],
  ES: [{ file: 'ES-CT-L', admin1: ['catalonia', 'cataluña', 'catalunya'] }, { file: 'ES-CT', admin1: ['catalonia', 'cataluña', 'catalunya'] }, { file: 'ES' }],
  CH: [{ file: 'CH' }],
  LI: [{ file: 'CH' }],
  DE: [{ file: 'DE-BY' }],
  FR: [{ file: 'FR' }],
  AD: [{ file: 'AD' }],
  SI: [{ file: 'SI' }],
  CZ: [{ file: 'CZ' }],
  PL: [{ file: 'PL' }],
  SK: [{ file: 'SK' }],
  RO: [{ file: 'RO' }],
  NO: [{ file: 'NO' }],
  SE: [{ file: 'SE' }],
  FI: [{ file: 'FI' }],
  GB: [{ file: 'GB' }],
  IS: [{ file: 'IS' }],
};

const REGION_KEY = 'fos:avy-region:';
const RATINGS_TTL_MS = 30 * 60 * 1000;

/* ---------------- region lookup ---------------- */

type Ring = number[][];
type Geometry = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };

function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inGeometry(g: Geometry, lon: number, lat: number): boolean {
  const polys = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates];
  return polys.some((p) => inRing(lon, lat, p[0]) && !p.slice(1).some((hole) => inRing(lon, lat, hole)));
}

async function regionAt(r: Resort): Promise<string | null> {
  const files = [...(COUNTRY_FILES[r.countryCode.toUpperCase()] ?? [])];
  if (!files.length) return null;
  const admin = r.region.toLowerCase();
  const rank = (f: { admin1?: string[] }) => (f.admin1?.some((a) => admin.includes(a)) ? 0 : 1);
  files.sort((a, b) => rank(a) - rank(b));
  for (const { file } of files) {
    const res = await fetch(`https://regions.avalanches.org/micro-regions/${file}_micro-regions.geojson.json`);
    if (!res.ok) continue;
    const gj = (await res.json()) as { features: { properties: { id: string }; geometry: Geometry }[] };
    const hit = gj.features.find((f) => f.geometry && inGeometry(f.geometry, r.lon, r.lat));
    if (hit) return hit.properties.id;
  }
  return null;
}

export async function resolveRegion(r: Resort): Promise<string | null> {
  if (BUILTIN_REGION[r.id]) return BUILTIN_REGION[r.id];
  const key = `${REGION_KEY}${r.lat.toFixed(3)},${r.lon.toFixed(3)}`;
  const cached = localStorage.getItem(key);
  if (cached != null) return cached || null;
  const id = await regionAt(r);
  try {
    localStorage.setItem(key, id ?? '');
  } catch {
    /* storage full: look it up again next time */
  }
  return id;
}

/* ---------------- ratings ---------------- */

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const ratingsMem = new Map<string, Promise<Record<string, number> | null>>();

function ratingsFor(date: string, force = false): Promise<Record<string, number> | null> {
  const key = `fos:avy-ratings:${date}`;
  if (!force && ratingsMem.has(date)) return ratingsMem.get(date)!;
  const p = (async () => {
    if (!force) {
      try {
        const c = JSON.parse(localStorage.getItem(key) ?? 'null') as { at: number; v: Record<string, number> | null } | null;
        if (c && Date.now() - c.at < RATINGS_TTL_MS) return c.v;
      } catch {
        /* ignore */
      }
    }
    try {
      const res = await fetch(`https://static.avalanche.report/eaws_bulletins/${date}/${date}.ratings.json`);
      const v = res.ok ? ((await res.json()) as { maxDangerRatings: Record<string, number> }).maxDangerRatings : null;
      try {
        localStorage.setItem(key, JSON.stringify({ at: Date.now(), v }));
      } catch {
        /* ignore */
      }
      return v;
    } catch {
      return null;
    }
  })();
  ratingsMem.set(date, p);
  return p;
}

function dayDanger(ratings: Record<string, number> | null, regionId: string, date: string): DayDanger | null {
  if (!ratings) return null;
  // Region files and bulletins don't always use the same granularity or spelling:
  // try the id, its sub-regions (IT-32-BZ-18 → -01, -02: take the worst),
  // its parent (AT-07-10-01 → AT-07-10), and "SI3" ↔ "SI-3".
  const variants = [regionId, regionId.replace(/^([A-Z]{2})(\d)/, '$1-$2')];
  const sub = (id: string) => Object.keys(ratings).filter((k) => k.startsWith(`${id}-`) && !k.includes(':'));
  for (const v of variants) {
    let id = v;
    if (ratings[id] == null && sub(id).length) {
      const kids = sub(id);
      const worst = (suffix: string) => Math.max(...kids.map((k) => ratings[`${k}${suffix}`] ?? ratings[k] ?? 0)) as DangerLevel;
      return { date, max: worst(''), high: worst(':high'), low: worst(':low'), am: worst(':am'), pm: worst(':pm') };
    }
    while (ratings[id] == null && id.lastIndexOf('-') > 2) id = id.slice(0, id.lastIndexOf('-'));
    if (ratings[id] == null) continue;
    const get = (k: string) => (ratings[k] ?? ratings[id] ?? 0) as DangerLevel;
    return { date, max: get(id), high: get(`${id}:high`), low: get(`${id}:low`), am: get(`${id}:am`), pm: get(`${id}:pm`) };
  }
  return null;
}

/* ---------------- full bulletin (detail page) ---------------- */

const ELEV_WORD: Record<string, string> = { treeline: 'treeline' };

function bandText(e?: { lowerBound?: string; upperBound?: string }): string {
  const f = (v: string) => ELEV_WORD[v] ?? `${Number(v).toLocaleString('en')} m`;
  if (e?.lowerBound && e?.upperBound) return `${f(e.lowerBound)} – ${f(e.upperBound)}`;
  if (e?.lowerBound) return `above ${f(e.lowerBound)}`;
  if (e?.upperBound) return `below ${f(e.upperBound)}`;
  return 'all elevations';
}

const LEVEL_OF: Record<string, DangerLevel> = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5 };

function stripHtml(s: string | undefined): string {
  if (!s) return '';
  // Keep paragraph breaks (<br>, </p>, </li>, </h2>) as newlines.
  const marked = s.replace(/<br\s*\/?>|<\/(p|li|h\d)>/gi, '\n');
  const d = new DOMParser().parseFromString(marked, 'text/html');
  return (d.body.textContent ?? '')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

interface CaamlBulletin {
  regions: { regionID: string }[];
  validTime: { startTime: string; endTime: string };
  publicationTime: string;
  dangerRatings?: { mainValue: string; elevation?: { lowerBound?: string; upperBound?: string }; validTimePeriod?: string; aspects?: string[] }[];
  lang?: string;
  avalancheProblems?: {
    problemType: string;
    aspects?: string[];
    elevation?: { lowerBound?: string; upperBound?: string };
    validTimePeriod?: string;
    comment?: string;
  }[];
  avalancheActivity?: { highlights?: string; comment?: string };
  snowpackStructure?: { comment?: string };
  tendency?: { highlights?: string; comment?: string; tendencyType?: string }[];
}

/**
 * Some services list the same problem once for the morning and once for the
 * afternoon. Merge identical ones; listed for both halves → all day.
 */
function mergeProblems(ps: AvyProblem[]): AvyProblem[] {
  const out: AvyProblem[] = [];
  for (const p of ps) {
    const key = (x: AvyProblem) => `${x.type}|${[...x.aspects].sort().join()}|${x.elevation}`;
    const same = out.find((o) => key(o) === key(p));
    if (!same) {
      out.push({ ...p });
      continue;
    }
    if (same.period !== p.period) same.period = 'all_day';
    if (!same.comment) same.comment = p.comment;
  }
  return out;
}

/** Which bulletin file a micro-region is published in. */
function serviceOf(regionId: string): string {
  if (regionId.startsWith('IT-32-')) return regionId.slice(0, 8);
  const [a, b] = regionId.split('-');
  return ['AT', 'IT', 'DE', 'ES'].includes(a) && b ? `${a}-${b}` : a;
}

export function officialUrl(regionId: string | null): string {
  if (!regionId) return 'https://www.avalanches.org/';
  const s = serviceOf(regionId);
  if (s === 'CH') return 'https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/';
  if (s === 'AT-07' || s === 'IT-32-BZ' || s === 'IT-32-TN') return 'https://avalanche.report/bulletin/latest';
  if (s === 'AT-08') return 'https://warndienste.cnv.at/dibos/lawine/index.html';
  return 'https://www.avalanches.org/';
}

async function fetchBulletin(regionId: string, date: string): Promise<AvyBulletin | null> {
  const key = `fos:avy-bulletin3:${date}:${regionId}`;
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? 'null') as { at: number; v: AvyBulletin | null } | null;
    if (c && Date.now() - c.at < RATINGS_TTL_MS) return c.v;
  } catch {
    /* ignore */
  }
  const s = serviceOf(regionId);
  // SLF's own API serves the current Swiss bulletin in English at a fraction of the EAWS file's size.
  const url =
    s === 'CH'
      ? 'https://aws.slf.ch/api/bulletin/caaml/en/json'
      : `https://static.avalanche.report/eaws_bulletins/${date}/${date}-${s}.json`;
  let v: AvyBulletin | null = null;
  try {
    const res = await fetch(url);
    if (res.ok) {
      const all = ((await res.json()) as { bulletins: CaamlBulletin[] }).bulletins;
      const ids = [regionId, regionId.replace(/^([A-Z]{2})(\d)/, '$1-$2')];
      const b =
        all.find((x) => x.regions.some((r) => ids.includes(r.regionID))) ??
        all.find((x) => x.regions.some((r) => ids.some((id) => r.regionID.startsWith(`${id}-`)))) ??
        all.find((x) => x.regions.some((r) => ids.some((id) => id.startsWith(r.regionID))));
      if (b) {
        v = {
          validFrom: b.validTime.startTime,
          validTo: b.validTime.endTime,
          published: b.publicationTime,
          bands: (b.dangerRatings ?? []).map((d) => ({
            level: LEVEL_OF[d.mainValue] ?? 0,
            elevation: bandText(d.elevation),
            aspects: d.aspects ?? [],
            period: (d.validTimePeriod as AvyProblem['period']) ?? 'all_day',
          })),
          problems: mergeProblems(
            (b.avalancheProblems ?? []).map((p) => ({
              type: p.problemType,
              aspects: p.aspects ?? [],
              elevation: bandText(p.elevation),
              period: (p.validTimePeriod as AvyProblem['period']) ?? 'all_day',
              comment: stripHtml(p.comment),
            })),
          ),
          lang: b.lang ?? (s === 'FR' ? 'fr' : 'en'),
          highlights: stripHtml(b.avalancheActivity?.highlights),
          activity: stripHtml(b.avalancheActivity?.comment),
          snowpack: stripHtml(b.snowpackStructure?.comment),
          tendency: stripHtml(b.tendency?.[0]?.highlights) || (b.tendency?.[0]?.tendencyType ?? ''),
        };
      }
    }
  } catch {
    return null;
  }
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), v }));
  } catch {
    /* ignore */
  }
  return v;
}

/* ---------------- public ---------------- */

export async function fetchAvalanche(r: Resort, opts: { details?: boolean; force?: boolean } = {}): Promise<AvyInfo | null> {
  const regionId = await resolveRegion(r);
  if (!regionId) return null;
  const now = new Date();
  const today = isoDate(now);
  const tomorrow = isoDate(new Date(now.getTime() + 86_400_000));
  const [rt, rm] = await Promise.all([ratingsFor(today, opts.force), ratingsFor(tomorrow, opts.force)]);
  const t = dayDanger(rt, regionId, today);
  const m = dayDanger(rm, regionId, tomorrow);
  // Bulletins switch at 17:00: from then on tomorrow's is the one in force.
  const current = now.getHours() >= 17 && m ? m : (t ?? m);
  const bulletin = opts.details && current ? await fetchBulletin(regionId, current.date) : null;
  return { regionId, current, today: t, tomorrow: m, bulletin, officialUrl: officialUrl(regionId) };
}

export const PROBLEM_LABEL: Record<string, string> = {
  new_snow: 'New snow',
  wind_slab: 'Wind slab',
  persistent_weak_layers: 'Persistent weak layers',
  wet_snow: 'Wet snow',
  gliding_snow: 'Gliding snow',
  cornices: 'Cornices',
  no_distinct_avalanche_problem: 'No distinct problem',
  favourable_situation: 'Favourable situation',
};
