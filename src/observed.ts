/**
 * Measured snow from automatic stations near a resort. Source: the Tyrol
 * avalanche service's station feed (avalanche.report, CORS open). It covers
 * Tyrol and the Arlberg; Switzerland's SLF network isn't readable from a browser.
 * HSD24 is the 24-hour change in snow depth: new snow minus settling, so it
 * reads a little below the true new snow.
 */
import type { Resort } from './resorts';

const URL = 'https://static.avalanche.report/weather_stations/stations.geojson';
const MAX_KM = 15;
const MAX_DELTA_M = 500;
const MAX_STATIONS = 5;
const MAX_AGE_H = 6;

export interface Station {
  name: string;
  elevation: number;
  km: number;
  depthCm: number;
  change24Cm: number;
}

export interface Observed {
  /** Median 24 h depth change of the stations (≥ 0), cm. */
  new24Cm: number;
  /** Median measured depth, cm. */
  depthCm: number;
  stations: Station[];
  /** Time of the measurements (ISO). */
  at: string;
}

interface Feature {
  geometry: { coordinates: number[] };
  properties: { name?: string; HS?: number | null; HSD24?: number | null; date?: string };
}

let cache: { at: number; features: Feature[] } | null = null;
let inflight: Promise<Feature[]> | null = null;

async function stations(): Promise<Feature[]> {
  if (cache && Date.now() - cache.at < 30 * 60_000) return cache.features;
  inflight ??= fetch(URL)
    .then((r) => (r.ok ? (r.json() as Promise<{ features: Feature[] }>) : { features: [] }))
    .then((j) => {
      cache = { at: Date.now(), features: j.features ?? [] };
      return cache.features;
    })
    .finally(() => (inflight = null));
  return inflight;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Nearby measured snow, or null when no station fits (outside Tyrol/Arlberg). */
export async function fetchObserved(r: Resort): Promise<Observed | null> {
  const kmPerLon = 111.32 * Math.cos((r.lat * Math.PI) / 180);
  const now = Date.now();
  const near: (Station & { date: string })[] = [];
  for (const f of await stations()) {
    const [lon, lat, el] = f.geometry?.coordinates ?? [];
    const p = f.properties ?? {};
    if (lon == null || lat == null || el == null || p.HS == null || p.HSD24 == null || !p.date) continue;
    if (now - Date.parse(p.date) > MAX_AGE_H * 3_600_000) continue;
    if (Math.abs(el - r.forecastElevation) > MAX_DELTA_M) continue;
    const km = Math.hypot((lon - r.lon) * kmPerLon, (lat - r.lat) * 111.32);
    if (km > MAX_KM) continue;
    near.push({ name: p.name ?? 'Station', elevation: el, km, depthCm: p.HS, change24Cm: p.HSD24, date: p.date });
  }
  if (!near.length) return null;
  const use = near.sort((a, b) => a.km - b.km).slice(0, MAX_STATIONS);
  return {
    new24Cm: Math.max(0, median(use.map((s) => s.change24Cm))),
    depthCm: median(use.map((s) => s.depthCm)),
    stations: use.map(({ date: _d, ...s }) => s),
    at: use.map((s) => s.date).sort().at(-1)!,
  };
}
