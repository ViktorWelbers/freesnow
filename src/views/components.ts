import type { DailySnow, HourlyPoint, Period, ResortForecast } from '../api';
import { icon, wxIcon } from '../ui/icons';
import {
  barColor,
  bestPowder,
  BIG_DAY_CM,
  POWDER_LABEL,
  powderQuality,
  type BarColor,
  type PowderPart,
} from '../snow';
import { getDepthOverride } from '../storage';
import { cm, dayOfMonth, esc, isWeekend, monthDay, temp, weekdayLetter, weekdayShort } from '../ui/format';

/* ---------------- shared bits ---------------- */

const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** `report`: a past day, shown as the 24 hours to the next morning (like a resort's snow report). */
export function dayTip(d: DailySnow, report = false): string {
  const c = barColor(d);
  const r = nextDay(d.date);
  const parts = [report ? `24 h to ${weekdayShort(r)} ${monthDay(r)}, 6 am` : `${weekdayShort(d.date)} ${monthDay(d.date)} (day + night)`];
  parts.push(d.snowCm >= 0.05 ? `${cm(d.snowCm)} cm` : 'no snow');
  if (d.snowMaxCm - d.snowMinCm >= 1) parts.push(`likely ${cm(d.snowMinCm)}–${cm(d.snowMaxCm)} cm`);
  if (c === 'purple') parts.push(d.rainMm >= 0.5 ? `${d.rainMm.toFixed(1)} mm rain up high` : 'rain on the lower mountain');
  parts.push(`${temp(d.tMinC)} / ${temp(d.tMaxC)}`);
  if (d.ensWeight > 0) parts.push(`${Math.round(d.ensWeight * 100)}% ensemble`);
  return parts.join(' · ');
}

export function legendHTML(): string {
  const item = (c: BarColor, label: string) => `<span class="lg"><i class="sw c-${c}"></i>${label}</span>`;
  return `<div class="legend">${item('blue', 'Snow')}${item('orange', '15 cm+')}${item('purple', 'Mixed / rain')}</div>`;
}

export function powderLegendHTML(): string {
  return `<div class="legend">
    <span class="lg"><i class="sw pq-excellent"></i>Great</span>
    <span class="lg"><i class="sw pq-good"></i>Good</span>
    <span class="lg"><i class="sw pq-okay"></i>Fair</span>
  </div>`;
}

/** Effective base: user's override if set, else the model. */
export function baseDepth(resortId: string, f: ResortForecast): { cm: number; source: 'reported' | 'model'; setAt?: number } {
  const o = getDepthOverride(resortId);
  if (o) return { cm: o.cm, source: 'reported', setAt: o.setAt };
  return { cm: f.currentSnowDepthM * 100, source: 'model' };
}

/* ---------------- daily bar chart (Snow Totals) ---------------- */

export interface BarsOpts {
  /** cm mapped to full height. */
  scaleMax: number;
  heightPx: number;
  showValues?: boolean;
  /** Greyed-out history drawn left of today. */
  past?: DailySnow[];
}

function barCol(d: DailySnow, o: BarsOpts, past = false): string {
  const c = barColor(d);
  let h = 0;
  if (c === 'blue' || c === 'orange' || (c === 'purple' && d.snowCm >= 0.5)) h = Math.max(3, Math.round((Math.min(d.snowCm, o.scaleMax) / o.scaleMax) * o.heightPx));
  else if (c === 'purple') h = 4; // rain only
  const val = o.showValues && d.snowCm >= 0.5 ? `<span class="bar-val">${cm(d.snowCm)}</span>` : '';
  return `<div class="bar-col${past ? ' past' : ''}" tabindex="0" data-tip="${esc(dayTip(d, past))}">
      ${val}<div class="bar c-${c}" style="height:${h}px"></div>
    </div>`;
}

function dayLabel(d: DailySnow, past = false, report = false): string {
  const date = report ? nextDay(d.date) : d.date;
  return `<span class="${isWeekend(date) ? 'we' : ''}${past ? ' past' : ''}"><b>${weekdayLetter(date)}</b><i>${dayOfMonth(date)}</i></span>`;
}

export function dailyBars(days: DailySnow[], o: BarsOpts): string {
  const past = o.past ?? [];
  const cols = [...past.map((d) => barCol(d, o, true)), ...days.map((d) => barCol(d, o))];
  // Past bars are morning reports: the last one is "today" (the 24 h to this morning).
  const labels = [...past.map((d) => dayLabel(d, true, true)), ...days.map((d) => dayLabel(d))];
  const n = past.length + days.length;
  const todayMarker = past.length
    ? `<div class="today-mark" style="left:${(past.length / n) * 100}%"><span>Today</span></div>`
    : '';
  return `<div class="bars-wrap" style="--n:${n}">
      ${todayMarker}
      <div class="bars" style="height:${o.heightPx + (o.showValues ? 16 : 0)}px">${cols.join('')}</div>
      <div class="bar-days">${labels.join('')}</div>
    </div>`;
}

/* ---------------- Powder rating strip ---------------- */

function powderTip(date: string, parts: PowderPart[]): string {
  return `${weekdayShort(date)} ${monthDay(date)} · ${parts.map((p) => `${p.label}: ${POWDER_LABEL[p.rating]} (${p.why})`).join(' · ')}`;
}

/** Three small bars per day (morning, midday, afternoon). */
export function powderStrip(f: ResortForecast, days: DailySnow[], opts: { past?: DailySnow[] } = {}): string {
  const past = opts.past ?? [];
  const all = [...past, ...days];
  const cells = all
    .map((d, i) => {
      const parts = powderQuality(f.hourly, d.date);
      const inner = parts
        ? parts.map((p) => `<i class="pq-${p.rating}" style="height:${p.rating === 'excellent' ? 100 : p.rating === 'good' ? 66 : 33}%"></i>`).join('')
        : '<i class="pq-none"></i><i class="pq-none"></i><i class="pq-none"></i>';
      return `<div class="pq-day${i < past.length ? ' past' : ''}" ${parts ? `tabindex="0" data-tip="${esc(powderTip(d.date, parts))}"` : ''}>${inner}</div>`;
    })
    .join('');
  const labels = all.map((d, i) => dayLabel(d, i < past.length)).join('');
  return `<div class="bars-wrap" style="--n:${all.length}">
      ${past.length ? `<div class="today-mark" style="left:${(past.length / all.length) * 100}%"><span>Today</span></div>` : ''}
      <div class="pq-row">${cells}</div>
      <div class="bar-days">${labels}</div>
    </div>`;
}

/* ---------------- hourly chart (detail) ---------------- */

export function hourlyChart(points: HourlyPoint[]): string {
  if (!points.length) return '<div class="muted">No hourly data.</div>';
  const W = 760;
  const H = 210;
  const padL = 34;
  const padR = 36;
  const padT = 14;
  const padB = 34;
  const iw = W - padL - padR;
  const ih = H - padT - padB;
  const bw = iw / points.length;

  const snowTop = Math.ceil(Math.max(1, ...points.map((p) => p.snowCm)));
  const temps = points.map((p) => p.tempC).filter((t): t is number => t != null);
  const tMin = Math.floor(Math.min(0, ...temps) - 1);
  const tMax = Math.ceil(Math.max(0, ...temps) + 1);
  const ty = (t: number) => padT + ih - ((t - tMin) / (tMax - tMin)) * ih;

  const bars = points
    .map((p, i) => {
      const x = padL + i * bw;
      const tip = `<title>${esc(hourTip(p))}</title>`;
      const amount = p.snowCm >= 0.05 ? p.snowCm : p.rainMm >= 0.1 ? Math.min(p.rainMm, snowTop) : 0;
      if (!amount) return `<rect x="${x.toFixed(1)}" y="${padT}" width="${bw.toFixed(1)}" height="${ih}" fill="transparent">${tip}</rect>`;
      const h = (amount / snowTop) * ih;
      const cls = p.rainMm >= 0.1 ? 'c-purple' : 'c-blue';
      return `<rect class="${cls}" x="${(x + 0.5).toFixed(1)}" y="${(padT + ih - h).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${h.toFixed(1)}" rx="1">${tip}</rect>`;
    })
    .join('');

  const line = points
    .map((p, i) => (p.tempC == null ? null : `${(padL + i * bw + bw / 2).toFixed(1)},${ty(p.tempC).toFixed(1)}`))
    .filter(Boolean)
    .join(' ');

  const ticks: string[] = [];
  points.forEach((p, i) => {
    const hr = Number(p.time.slice(11, 13));
    const x = padL + i * bw;
    if (hr === 0 && i > 0) ticks.push(`<line class="grid-day" x1="${x}" x2="${x}" y1="${padT}" y2="${padT + ih}"/>`);
    if (hr % 6 === 0) ticks.push(`<text class="ax" x="${x}" y="${H - padB + 13}" text-anchor="middle">${hr === 0 ? '0h' : hr}</text>`);
    if (hr === 12) ticks.push(`<text class="ax day" x="${x}" y="${H - 4}" text-anchor="middle">${weekdayShort(p.time)} ${dayOfMonth(p.time)}</text>`);
  });

  const zeroY = ty(0);
  const yTicksT = [tMin, 0, tMax].filter((v, i, a) => a.indexOf(v) === i);
  return `<svg class="hourly" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hourly snowfall and temperature">
      <line class="grid" x1="${padL}" x2="${W - padR}" y1="${padT + ih}" y2="${padT + ih}"/>
      <line class="grid" x1="${padL}" x2="${W - padR}" y1="${padT}" y2="${padT}"/>
      ${ticks.join('')}
      <line class="zero" x1="${padL}" x2="${W - padR}" y1="${zeroY}" y2="${zeroY}"/>
      ${bars}
      <polyline class="temp-line" points="${line}"/>
      <text class="ax" x="${padL - 6}" y="${padT + 4}" text-anchor="end">${snowTop}</text>
      <text class="ax" x="${padL - 6}" y="${padT + ih}" text-anchor="end">0</text>
      <text class="ax unit" x="${padL - 6}" y="${padT + ih / 2}" text-anchor="end">cm/h</text>
      ${yTicksT.map((t) => `<text class="ax temp" x="${W - padR + 6}" y="${ty(t) + 4}">${t}°</text>`).join('')}
    </svg>`;
}

function hourTip(p: HourlyPoint): string {
  const parts = [`${weekdayShort(p.time)} ${p.time.slice(11, 16)}`];
  if (p.snowCm >= 0.05) parts.push(`${p.snowCm.toFixed(1)} cm snow`);
  if (p.rainMm >= 0.1) parts.push(`${p.rainMm.toFixed(1)} mm rain`);
  parts.push(temp(p.tempC));
  if (p.windKmh != null) parts.push(`wind ${Math.round(p.windKmh)} km/h`);
  if (p.freezingLevelM != null) parts.push(`0° line ${Math.round(p.freezingLevelM)} m`);
  return parts.join(' · ');
}


/* ---------------- 12-hour day / night table ---------------- */

/** Day + Night rows per date: temp, sky, snow ratio, 12-hour snowfall bar with likely range. */
export function periodTable(periods: Period[], hourly: HourlyPoint[], today: string): string {
  const scale = Math.max(10, ...periods.map((p) => p.snowHiCm));
  const byDate = new Map<string, Period[]>();
  for (const p of periods) {
    if (!byDate.has(p.date)) byDate.set(p.date, []);
    byDate.get(p.date)!.push(p);
  }
  const row = (p: Period, first: boolean, n: number) => {
    const has = p.snowHiCm >= 0.5;
    const c = !has ? 'none' : p.mixed ? 'purple' : p.snowCm >= BIG_DAY_CM ? 'orange' : 'blue';
    const lo = Math.floor(p.snowLoCm);
    const hi = Math.max(Math.round(p.snowHiCm), lo + 1);
    const amount = has ? `${lo}–${hi} cm` : '0 cm';
    const w = Math.max(3, Math.round((p.snowCm / scale) * 100));
    const wl = windLevel(p.windKmh, p.gustKmh);
    const windy = wl === 'windy' || wl === 'stormy';
    const tip = [
      `${p.night ? 'Night 18–06' : 'Day 06–18'}`,
      has ? `best guess ${cm(p.snowCm)} cm` : 'no snow',
      p.rainMm >= 0.5 ? `${p.rainMm.toFixed(1)} mm rain` : '',
      p.mixed ? 'rain/mixed on the lower mountain' : '',
      p.windKmh != null ? `wind ${Math.round(p.windKmh)} km/h, gusts ${Math.round(p.gustKmh ?? 0)}${windy ? ` (${WIND_LABEL[wl].toLowerCase()})` : ''}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const best = !p.night ? bestPowder(powderQuality(hourly, p.date)) : null;
    const pq = best === 'okay' ? null : best;
    const isToday = p.date === today;
    return `<tr class="${first ? 'first' : ''}${p.night ? ' night' : ''}">
      ${first ? `<th class="pd" rowspan="${n}"><b>${isToday ? 'Today' : weekdayShort(p.date)}</b><span>${dayOfMonth(p.date)}</span></th>` : ''}
      <td class="pt">${temp(p.tempC)}</td>
      <td class="pw"><span class="pw-in">${wxIcon(p.weatherCode, 20, !p.night)}${windy ? `<span class="pwind w-${wl}" title="${WIND_LABEL[wl]}: gusts ${Math.round(p.gustKmh ?? 0)} km/h">${icon.wind(14)}</span>` : ''}</span></td>
      <td class="pq">${pq ? `<span class="pq-dot pq-${pq}" title="Snow quality: ${POWDER_LABEL[pq]}"></span>` : ''}</td>
      <td class="pr${has ? ` t-${c}` : ' muted'}">${has && p.ratio ? `${Math.round(p.ratio)}:1` : '--'}</td>
      <td class="ps" data-tip="${esc(tip)}" tabindex="0"><div class="ps-in"><span class="pbar c-${c}" style="width:${has ? w : 0}%"></span><span class="pamt${has ? ` t-${c}` : ''}">${amount}</span></div></td>
    </tr>`;
  };
  const body = [...byDate.values()].map((ps) => ps.map((p, i) => row(p, i === 0, ps.length)).join('')).join('');
  return `<table class="periods">
      <thead><tr><th></th><th>Temp</th><th></th><th title="Best snow quality of the day (Great / Good)">Snow<br>qual.</th><th>Snow<br>ratio</th><th>12-hr<br>snowfall</th></tr></thead>
      <tbody>${body}</tbody>
    </table>`;
}

/* ---------------- wind ---------------- */

export type WindLevel = 'calm' | 'breezy' | 'windy' | 'stormy';

/**
 * What the wind means for skiing, mostly from gusts (lifts react to peaks):
 * under 40 km/h nothing to note; 40–60 noticeably windy; from 60 lifts may run
 * slower or pause; from 80 exposed chairlifts and gondolas often close.
 */
export function windLevel(meanKmh: number | null, gustKmh: number | null): WindLevel {
  const g = gustKmh ?? (meanKmh ?? 0) * 1.6;
  const m = meanKmh ?? 0;
  if (g >= 80 || m >= 50) return 'stormy';
  if (g >= 60 || m >= 35) return 'windy';
  if (g >= 40 || m >= 20) return 'breezy';
  return 'calm';
}

export const WIND_LABEL: Record<WindLevel, string> = {
  calm: 'Light',
  breezy: 'Breezy',
  windy: 'Lift holds possible',
  stormy: 'Lift closures likely',
};

/** "34 km/h, gusts 77" + what it means for the lifts. */
export function windCell(meanKmh: number | null, gustKmh: number | null, dirDeg: number | null = null): string {
  if (meanKmh == null) return '–';
  const lvl = windLevel(meanKmh, gustKmh);
  return `<span class="wind-cell"><span>${dirDeg != null ? `<b class="wdir-txt">${compass(dirDeg)}</b> ` : ''}${Math.round(meanKmh)} km/h${gustKmh != null ? `<span class="muted">, gusts ${Math.round(gustKmh)}</span>` : ''}</span>${lvl === 'calm' ? '' : `<span class="wind-tag w-${lvl}">${WIND_LABEL[lvl]}</span>`}</span>`;
}

/* ---------------- wind strip (resort page) ---------------- */

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Arrow pointing where the wind blows TO (from `deg`). */
function windArrow(deg: number): string {
  return `<svg class="warrow" viewBox="0 0 12 12" width="11" height="11" style="transform:rotate(${Math.round(deg + 180)}deg)"><path d="M6 1v9M2.5 6.5 6 10l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}


export function windLegendHTML(): string {
  return `<div class="legend">
    <span class="lg"><i class="sw w-bg-breezy"></i>Breezy</span>
    <span class="lg"><i class="sw w-bg-windy"></i>Lift holds possible</span>
    <span class="lg"><i class="sw w-bg-stormy"></i>Lift closures likely</span>
  </div>`;
}

/**
 * One column per day, same axis as Snow Totals and Powder: the bar is the
 * strongest gust, the darker inner bar the strongest average wind, the color
 * what it means for the lifts. A dashed line marks 60 km/h gusts.
 */
export function windStrip(days: DailySnow[], opts: { past?: DailySnow[]; heightPx?: number } = {}): string {
  const past = opts.past ?? [];
  const all = [...past, ...days];
  const H = opts.heightPx ?? 64;
  const scale = Math.max(90, ...all.map((d) => d.gustMaxKmh ?? 0));
  const px = (v: number) => Math.max(2, Math.round((Math.min(v, scale) / scale) * H));
  const cols = all
    .map((d, i) => {
      if (d.windMaxKmh == null) return `<div class="bar-col${i < past.length ? ' past' : ''}"></div>`;
      const g = d.gustMaxKmh ?? d.windMaxKmh;
      const lvl = windLevel(d.windMaxKmh, d.gustMaxKmh);
      const dir = d.windDirDeg != null ? compass(d.windDirDeg) : null;
      const lee = d.windDirDeg != null ? compass(d.windDirDeg + 180) : null;
      const tip = `${weekdayShort(d.date)} ${monthDay(d.date)} · wind up to ${Math.round(d.windMaxKmh)} km/h, gusts ${Math.round(g)} km/h${dir ? `, mostly from ${dir}` : ''}${lvl === 'calm' ? '' : ` · ${WIND_LABEL[lvl]}`}${dir && lvl !== 'calm' ? ` · blown snow collects on ${lee}-facing slopes` : ''}`;
      const val = lvl === 'windy' || lvl === 'stormy' ? `<span class="bar-val w-${lvl}">${Math.round(g)}</span>` : '';
      return `<div class="bar-col wind-col${i < past.length ? ' past' : ''}" tabindex="0" data-tip="${esc(tip)}">
          ${val}<div class="wbar w-bg-${lvl}" style="height:${px(g)}px"><i style="height:${px(d.windMaxKmh)}px"></i></div>
        </div>`;
    })
    .join('');
  const labels = all.map((d, i) => dayLabel(d, i < past.length)).join('');
  const arrows = all
    .map((d, i) => `<span class="wdir${i < past.length ? ' past' : ''} w-${windLevel(d.windMaxKmh, d.gustMaxKmh)}" ${d.windDirDeg != null ? `title="from ${compass(d.windDirDeg)}"` : ''}>${d.windDirDeg != null ? windArrow(d.windDirDeg) : ''}</span>`)
    .join('');
  return `<div class="bars-wrap" style="--n:${all.length}">
      ${past.length ? `<div class="today-mark" style="left:${(past.length / all.length) * 100}%"><span>Today</span></div>` : ''}
      <div class="bars wind-bars" style="height:${H + 16}px">
        <div class="wind-line" style="bottom:${px(60)}px"></div>
        ${cols}
      </div>
      <div class="wind-dirs">${arrows}</div>
      <div class="bar-days">${labels}</div>
    </div>`;
}
