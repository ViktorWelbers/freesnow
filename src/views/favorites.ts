import type { ResortForecast } from '../api';
import type { Resort } from '../resorts';
import { barColor, computeSnow, findStorms } from '../snow';
import { state, type Tab } from '../state';
import { cm, dayOfMonth, esc, flagTile, isWeekend, relDay, resortMeta, temp, weekdayLetter, weekdayShort } from '../ui/format';
import { icon, wxIcon, wxKind, WX_LABEL } from '../ui/icons';
import { baseDepth, dailyBars, dayTip, legendHTML, powderLegendHTML, powderStrip } from './components';
import { avyChip } from './avalanche';

const TABS: { id: Tab; label: string }[] = [
  { id: 'summary', label: 'Snow Totals' },
  { id: 'forecast', label: 'Daily Snow' },
  { id: 'powder', label: 'Powder' },
  { id: 'weather', label: 'Weather' },
];

/** Shared bar scale across all cards so resorts are comparable (min 20 cm). */
function scaleMax(resorts: Resort[]): number {
  let m = 20;
  for (const r of resorts) {
    const l = state.forecasts.get(r.id);
    if (l?.status === 'ready') for (const d of l.forecast.days.slice(0, 15)) m = Math.max(m, d.snowCm);
  }
  return m;
}

export function favoritesView(resorts: Resort[], lastUpdated: number | null): string {
  const tabs = TABS.map(
    (t) =>
      `<button class="seg${state.tab === t.id ? ' on' : ''}" data-action="tab" data-tab="${t.id}">${t.label}</button>`,
  ).join('');

  const scale = scaleMax(resorts);
  const cards = resorts.length
    ? resorts.map((r, i) => card(r, i, resorts.length, scale)).join('')
    : `<div class="empty">
        <div class="empty-ico">${icon.star(28)}</div>
        <h3>No favorites yet</h3>
        <p>Pick the ski areas you care about. Search for any place, or start from the suggestions.</p>
        <a class="btn primary" href="#/explore">${icon.search(16)} Find resorts</a>
      </div>`;

  return `
    <section class="page">
      <div class="page-head">
        <div>
          <h1>Favorites</h1>
          <p class="sub">${resorts.length} location${resorts.length === 1 ? '' : 's'}${
            lastUpdated ? ` · updated ${new Date(lastUpdated).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}` : ''
          }</p>
        </div>
        <div class="head-actions">
          <button class="icon-btn${state.refreshing ? ' spinning' : ''}" data-action="refresh" title="Refresh forecasts">${icon.refresh()}</button>
          <button class="icon-btn${state.editing ? ' on' : ''}" data-action="edit" title="${state.editing ? 'Done' : 'Edit favorites'}">${state.editing ? '<span class="done">Done</span>' : icon.edit()}</button>
        </div>
      </div>
      <div class="toolbar">
        <div class="segmented" role="tablist">${tabs}</div>
        ${state.tab === 'powder' ? powderLegendHTML() : state.tab !== 'weather' ? legendHTML() : ''}
      </div>
      <div class="cards">${cards}</div>
    </section>`;
}

/* ---------------- card ---------------- */

function card(r: Resort, idx: number, total: number, scale: number): string {
  const load = state.forecasts.get(r.id) ?? { status: 'loading' as const };
  const editCtl = state.editing
    ? `<div class="edit-ctl">
        <button class="icon-btn sm" data-action="move" data-id="${r.id}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} title="Move up">${icon.up()}</button>
        <button class="icon-btn sm" data-action="move" data-id="${r.id}" data-dir="1" ${idx === total - 1 ? 'disabled' : ''} title="Move down">${icon.down()}</button>
        <button class="icon-btn sm danger" data-action="unfav" data-id="${r.id}" title="Remove from favorites">${icon.close()}</button>
      </div>`
    : '';

  let right = '';
  let body: string;
  if (load.status === 'loading') {
    body = `<div class="card-body skeleton"><div class="sk sk-line"></div><div class="sk sk-bars"></div></div>`;
  } else if (load.status === 'error') {
    body = `<div class="card-body card-error">Couldn't load forecast — ${esc(load.message)}
      <button class="btn sm" data-action="retry" data-id="${r.id}">Retry</button></div>`;
  } else {
    const f = load.forecast;
    const base = baseDepth(r.id, f);
    right = `<div class="card-now">
        <span class="now-wx" title="${WX_LABEL[wxKind(f.current.weatherCode)]}">${wxIcon(f.current.weatherCode, 20, f.current.isDay)} ${temp(f.current.tempC)}</span>
        <span class="now-meta">${avyChip(state.avalanche.get(r.id), f.days[0]?.date ?? '')}<span class="now-base${base.source === 'reported' ? ' reported' : ''}" title="${base.source === 'reported' ? 'Base depth you entered' : 'Modeled snow depth'}">${Math.round(base.cm)} cm base</span></span>
      </div>`;
    body =
      state.tab === 'summary'
        ? summaryBody(f, scale)
        : state.tab === 'forecast'
          ? forecastBody(f)
          : state.tab === 'powder'
            ? powderStrip(f, f.days.slice(0, 15))
            : weatherBody(f);
    body = `<div class="card-body">${body}</div>${footer(f)}`;
  }

  const head = `<div class="card-head">
      ${flagTile(r.countryCode)}
      <div class="card-titles">
        <h2>${esc(r.name)}</h2>
        <p>${resortMeta(r)}</p>
      </div>
      ${state.editing ? editCtl : right}
    </div>`;

  return state.editing
    ? `<article class="card editing">${head}${body}</article>`
    : `<a class="card" href="#/resort/${encodeURIComponent(r.id)}">${head}${body}</a>`;
}

function footer(f: ResortForecast): string {
  const past = f.pastDays.reduce((a, d) => a + d.snowCm, 0);
  const storm = findStorms(f.days.slice(0, 15))[0];
  const today = f.days[0]?.date ?? '';
  const stormTxt = storm
    ? `Next snow <b>${relDay(storm.start, today)}${storm.end !== storm.start ? `–${relDay(storm.end, today)}` : ''}</b> · <b class="t-${storm.color}">${cm(storm.totalCm)} cm</b>${storm.color === 'purple' ? ' · mixed' : ''}`
    : 'No significant snow in the next 15 days';
  return `<div class="card-foot">
      <span>Last ${f.pastDays.length} days <b>${cm(past)} cm</b></span>
      <span class="dot">•</span>
      <span>${stormTxt}</span>
    </div>`;
}

/* ---------------- tab: Snow Totals ---------------- */

function summaryBody(f: ResortForecast, scale: number): string {
  const snow = computeSnow(f);
  const heads = snow.windows
    .map(
      (w) => `<div class="sum-head" data-tip="Likely ${cm(w.rangeMinCm)}–${cm(w.rangeMaxCm)} cm (${w.rangeFromEnsemble ? 'ECMWF ensemble 10–90%' : 'model range'})${w.color === 'purple' ? ' · rain/mixed on the mountain' : ''}">
        <div class="sum-label">${w.label}</div>
        <div class="sum-total"><span class="t-${w.color}">${cm(w.newSnowCm)}cm</span></div>
      </div>`,
    )
    .join('');
  return `<div class="summary">
      <div class="sum-heads">${heads}</div>
      ${dailyBars(f.days.slice(0, 15), { scaleMax: scale, heightPx: 70 })}
    </div>`;
}

/* ---------------- tab: Daily Snow ---------------- */

function forecastBody(f: ResortForecast): string {
  const days = f.days.slice(0, 15);
  const cells = days
    .map((d) => {
      const c = barColor(d);
      const val = d.snowCm >= 0.05 ? cm(d.snowCm) : c === 'purple' ? '<small>rain</small>' : '–';
      return `<div class="fc-cell${isWeekend(d.date) ? ' we' : ''}" data-tip="${esc(dayTip(d))}">
          <span class="fc-wd">${weekdayLetter(d.date)}</span>
          <span class="fc-d">${dayOfMonth(d.date)}</span>
          <span class="fc-v bg-${c}">${val}</span>
          <span class="fc-t">${temp(d.tMaxC)}</span>
        </div>`;
    })
    .join('');
  return `<div class="fc-grid">${cells}</div>`;
}

/* ---------------- tab: Weather ---------------- */

function weatherBody(f: ResortForecast): string {
  const today = f.days[0]?.date ?? '';
  const cells = f.days
    .slice(0, 10)
    .map(
      (d) => `<div class="wx-cell" title="${WX_LABEL[wxKind(d.weatherCode)]}">
        <span class="wx-day">${relDay(d.date, today) === 'Today' ? 'Today' : weekdayShort(d.date)}</span>
        ${wxIcon(d.weatherCode, 26)}
        <span class="wx-hi">${temp(d.tMaxC)}</span>
        <span class="wx-lo">${temp(d.tMinC)}</span>
        <span class="wx-wind">${icon.wind(12)} ${d.windMaxKmh != null ? Math.round(d.windMaxKmh) : '–'}</span>
        <span class="wx-fl" title="Freezing level">${d.freezingLevelM != null ? `${(d.freezingLevelM / 1000).toFixed(1)}k` : '–'}</span>
      </div>`,
    )
    .join('');
  return `<div class="wx-row">${cells}</div>
    <div class="wx-key"><span>${icon.wind(12)} max wind km/h</span><span>freezing level, km</span></div>`;
}
