/* Inline SVG icons (stroke-based, 24×24) — no emoji fonts, no icon library. */

const svg = (body: string, size = 18, cls = '') =>
  `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icon = {
  logo: (s = 22) =>
    svg(
      '<path d="M12 2v20M4.2 6.5l15.6 11M19.8 6.5l-15.6 11"/><path d="M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M3.2 9.7l3.4.9-.9 3.4M20.8 14.3l-3.4-.9.9-3.4M3.2 14.3l3.4-.9-.9-3.4M20.8 9.7l-3.4.9.9 3.4"/>',
      s,
    ),
  star: (s = 18, filled = false) =>
    svg(
      '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
      s,
      filled ? 'filled' : '',
    ),
  search: (s = 18) => svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>', s),
  edit: (s = 18) => svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>', s),
  refresh: (s = 18) => svg('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>', s),
  back: (s = 20) => svg('<path d="m15 5-7 7 7 7"/>', s),
  up: (s = 16) => svg('<path d="m6 15 6-6 6 6"/>', s),
  down: (s = 16) => svg('<path d="m6 9 6 6 6-6"/>', s),
  close: (s = 16) => svg('<path d="M6 6l12 12M18 6 6 18"/>', s),
  download: (s = 16) => svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', s),
  plus: (s = 16) => svg('<path d="M12 5v14M5 12h14"/>', s),
  chevron: (s = 16) => svg('<path d="m9 6 6 6-6 6"/>', s),
  wind: (s = 14) => svg('<path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7"/>', s),
  drop: (s = 14) => svg('<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>', s),
  mountain: (s = 14) => svg('<path d="m3 20 6.5-11 4 6 2.5-3.5L21 20z"/>', s),
  freezing: (s = 14) =>
    svg('<path d="M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M2 9h5M17 9h5"/>', s),
  camera: (s = 16) =>
    svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', s),
  external: (s = 14) => svg('<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>', s),
  trash: (s = 16) => svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', s),
};

/* ---------------- weather icons (WMO weather codes) ---------------- */

const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>';
const MOON = '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>';
const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 11.5 3.3 3.3 0 0 0 7 18z"/>';
const SMALL_SUN_CLOUD =
  '<path d="M8.5 3.5v1.3M3.5 8.5h1.3M5 5l.9.9M12 5l-.9.9"/><path d="M5.8 10.8A3.4 3.4 0 0 1 11.7 7.6"/><path d="M8.5 19.5h9a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.6 1.4 2.8 2.8 0 0 0 .1 5.6z"/>';
const SMALL_MOON_CLOUD =
  '<path d="M11.6 8.4A3.9 3.9 0 0 1 6.6 3.4a4.2 4.2 0 0 0-1.9 6.9"/><path d="M8.5 19.5h9a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.6 1.4 2.8 2.8 0 0 0 .1 5.6z"/>';
const CLOUD_HI = '<path d="M7 14h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 7.5 3.3 3.3 0 0 0 7 14z"/>';
const RAIN = '<path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>';
const SNOW = '<path d="M8 17.5v.01M12 19.5v.01M16 17.5v.01M10 21v.01M14 21v.01" stroke-width="2.6"/>';
const BOLT = '<path d="m12 14-2 4h4l-2 4"/>';
const FOG = '<path d="M4 15h16M6 18.5h12M8 22h8"/>';

export type WxKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'thunder';

export function wxKind(code: number | null): WxKind {
  if (code == null) return 'cloudy';
  if (code === 0 || code === 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'thunder';
  return 'cloudy';
}

export const WX_LABEL: Record<WxKind, string> = {
  clear: 'Clear',
  partly: 'Partly cloudy',
  cloudy: 'Cloudy',
  fog: 'Fog',
  drizzle: 'Drizzle',
  rain: 'Rain',
  snow: 'Snow',
  thunder: 'Thunderstorm',
};

export function wxIcon(code: number | null, size = 22, isDay = true): string {
  const k = wxKind(code);
  const body: Record<WxKind, string> = {
    clear: isDay ? SUN : MOON,
    partly: isDay ? SMALL_SUN_CLOUD : SMALL_MOON_CLOUD,
    cloudy: CLOUD,
    fog: CLOUD_HI + FOG,
    drizzle: CLOUD_HI + RAIN,
    rain: CLOUD_HI + RAIN,
    snow: CLOUD_HI + SNOW,
    thunder: CLOUD_HI + BOLT,
  };
  return svg(body[k], size, `wx wx-${k}`);
}
