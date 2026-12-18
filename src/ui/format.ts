import type { Resort } from '../resorts';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );
}

export const parseDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);

const wdShort = new Intl.DateTimeFormat('en', { weekday: 'short' });
const wdLong = new Intl.DateTimeFormat('en', { weekday: 'long' });
const monDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

export const weekdayShort = (iso: string) => wdShort.format(parseDate(iso));
export const weekdayLetter = (iso: string) => wdShort.format(parseDate(iso)).slice(0, 1);
export const weekdayLong = (iso: string) => wdLong.format(parseDate(iso));
export const monthDay = (iso: string) => monDay.format(parseDate(iso));
export const dayOfMonth = (iso: string) => parseDate(iso).getDate();
export const isWeekend = (iso: string) => [0, 6].includes(parseDate(iso).getDay());

export function relDay(iso: string, todayIso: string): string {
  const diff = Math.round((parseDate(iso).getTime() - parseDate(todayIso).getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return weekdayShort(iso);
}

export const elev = (m: number) => `${Math.round(m).toLocaleString('en')} m`;

/** Snow amount: one decimal below 1 cm ("0.4"), whole numbers above. */
export function cm(v: number): string {
  if (v <= 0.05) return '0';
  return v < 1 ? v.toFixed(1) : String(Math.round(v));
}

export const temp = (v: number | null) => (v == null ? '–' : `${Math.round(v)}°`);

export function ago(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function resortMeta(r: Resort): string {
  return [elev(r.forecastElevation), r.region, r.country].filter(Boolean).map(esc).join(' • ');
}

/** Square flag tile; CH and AT drawn in CSS, others via emoji. */
export function flagTile(cc: string): string {
  const c = cc.toUpperCase();
  if (c === 'CH' || c === 'AT') return `<span class="flag flag-${c.toLowerCase()}" aria-label="${c}"></span>`;
  const emoji = /^[A-Z]{2}$/.test(c)
    ? String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
    : '🏔';
  return `<span class="flag flag-emoji" aria-label="${esc(c)}">${emoji}</span>`;
}
