export interface Resort {
  id: string;
  name: string;
  /** State / canton / province. */
  region: string;
  country: string;
  /** ISO 3166-1 alpha-2, e.g. "CH". */
  countryCode: string;
  lat: number;
  lon: number;
  /**
   * Elevation (m) at which the forecast is computed (Open-Meteo `elevation`
   * override) — mid-mountain to summit, never the valley, so the numbers
   * reflect the ski area instead of the parking lot.
   */
  forecastElevation: number;
  /**
   * Lowest regularly skied terrain (m) — not a valley station whose run is
   * rarely open. Used for the purple (mixed precip) rule:
   * rain anywhere on the mountain (snow level above the base) = mixed precip.
   * Defaults to forecastElevation − 700 when unknown.
   */
  baseElevation?: number;
  /** Added by the user via Explore (stored in localStorage). */
  custom?: boolean;
}

/**
 * Built-in resorts. Points verified against Open-Meteo's elevation endpoint
 * (2026-12-18).
 */
export const BUILTIN_RESORTS: Resort[] = [
  {
    id: 'sonnenkopf',
    name: 'Klösterle/Sonnenkopf',
    region: 'Vorarlberg',
    country: 'Austria',
    countryCode: 'AT',
    // Summit point above Klösterle — terrain 1788 m.
    lat: 47.11,
    lon: 10.04,
    forecastElevation: 1789,
    baseElevation: 1100,
  },
  {
    id: 'wildhaus',
    name: 'Wildhaus - Toggenburg',
    region: 'Sankt Gallen',
    country: 'Switzerland',
    countryCode: 'CH',
    lat: 47.20583,
    lon: 9.35402,
    forecastElevation: 1766,
    baseElevation: 910,
  },
  {
    id: 'pizol',
    name: 'Pizol',
    region: 'Sankt Gallen',
    country: 'Switzerland',
    countryCode: 'CH',
    // Ski area above Wangs / Bad Ragaz (terrain ~1885 m). The old point
    // (47.206, 9.319) was near Appenzell, ~20 km off.
    lat: 46.99,
    lon: 9.41,
    forecastElevation: 1909,
    baseElevation: 1500, // Furt; the Wangs valley station (520 m) run is rarely open
  },
  {
    id: 'engelberg',
    name: 'Engelberg-Titlis',
    region: 'Obwalden',
    country: 'Switzerland',
    countryCode: 'CH',
    lat: 46.82107,
    lon: 8.40133,
    forecastElevation: 1700,
    baseElevation: 1000,
  },
  {
    id: 'ski-arlberg',
    name: 'St. Anton am Arlberg',
    region: 'Tirol',
    country: 'Austria',
    countryCode: 'AT',
    lat: 47.13,
    lon: 10.294,
    forecastElevation: 2000,
    baseElevation: 1304,
  },
];
