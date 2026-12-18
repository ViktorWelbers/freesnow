import type { ResortForecast } from '../api';
import type { Resort } from '../resorts';
import { barColor, bestPowder, computeSnow, findStorms, POWDER_LABEL, powderQuality } from '../snow';
import { state } from '../state';
import { isFavorite } from '../storage';
import { ago, cm, elev, esc, flagTile, monthDay, relDay, resortMeta, temp } from '../ui/format';
import { icon, wxIcon, wxKind, WX_LABEL } from '../ui/icons';
import { baseDepth, dailyBars, hourlyChart, legendHTML, periodTable, powderLegendHTML, powderStrip, windCell, windLegendHTML, windStrip } from './components';
import { avyBanner, avyPanel } from './avalanche';

export function detailView(r: Resort | undefined): string {
  if (!r) {
    return `<section class="page"><div class="empty"><h3>Resort not found</h3>
      <a class="btn" href="#/">Back to favorites</a></div></section>`;
  }
  const fav = isFavorite(r.id);
  const load = state.forecasts.get(r.id) ?? { status: 'loading' as const };

  const head = `<div class="detail-head">
      <a class="icon-btn" href="#/" title="Back">${icon.back()}</a>
      ${flagTile(r.countryCode)}
      <div class="card-titles">
        <h1>${esc(r.name)}</h1>
        <p>${resortMeta(r)}</p>
      </div>
      <button class="btn fav${fav ? ' on' : ''}" data-action="fav" data-id="${r.id}">${icon.star(16, fav)} ${fav ? 'Favorite' : 'Add to favorites'}</button>
    </div>`;

  let body: string;
  if (load.status === 'loading') {
    body = `<div class="panel skeleton"><div class="sk sk-line"></div><div class="sk sk-bars"></div></div>`;
  } else if (load.status === 'error') {
    body = `<div class="panel card-error">Couldn't load forecast — ${esc(load.message)}
      <button class="btn sm" data-action="retry" data-id="${r.id}">Retry</button></div>`;
  } else {
    body = detailBody(r, load.forecast);
  }
  return `<section class="page detail">${head}${body}</section>`;
}

function detailBody(r: Resort, f: ResortForecast): string {
  const snow = computeSnow(f);
  const base = baseDepth(r.id, f);
  const past = f.pastDays.reduce((a, d) => a + d.snowCm, 0);
  const today = f.days[0]?.date ?? '';
  const storms = findStorms(f.days.slice(0, 15));
  const scale = Math.max(20, ...[...f.pastDays, ...f.days.slice(0, 15)].map((d) => d.snowCm));
  const next15 = snow.windows.reduce((a, w) => a + w.newSnowCm, 0);

  const stat = (label: string, value: string, sub = '', cls = '') =>
    `<div class="stat ${cls}"><div class="stat-label">${label}</div><div class="stat-value">${value}</div>${sub ? `<div class="stat-sub">${sub}</div>` : ''}</div>`;

  const baseEditor = `<form class="base-form" data-form="depth" data-id="${r.id}">
      <input type="number" name="cm" min="0" max="1000" step="1" placeholder="${Math.round(f.currentSnowDepthM * 100)}" value="${base.source === 'reported' ? Math.round(base.cm) : ''}" aria-label="Reported base depth in cm"/>
      <button class="btn sm" type="submit">Set</button>
      ${base.source === 'reported' ? `<button class="btn sm ghost" type="button" data-action="clear-depth" data-id="${r.id}">Use model</button>` : ''}
    </form>`;

  const stats = `<div class="stats">
      ${stat('Base depth', `${Math.round(base.cm)}<small> cm</small>`, base.source === 'reported' ? `reported ${ago(base.setAt!)} · model ${Math.round(f.currentSnowDepthM * 100)} cm` : 'model estimate · set your own ↓')}
      ${stat(`Last ${f.pastDays.length} days`, `${cm(past)}<small> cm</small>`)}
      ${snow.windows.map((w) => stat(w.label.replace('Next ', ''), `<span class="t-${w.color}">${cm(w.newSnowCm)}</span><small> cm</small>`, `likely ${cm(w.rangeMinCm)}–${cm(w.rangeMaxCm)} cm${w.rangeFromEnsemble ? ' · ensemble' : ''}${w.color === 'purple' ? '<br>rain/mixed on the mountain' : ''}`)).join('')}
      ${stat('Now', `${wxIcon(f.current.weatherCode, 22, f.current.isDay)} ${temp(f.current.tempC)}`, `${WX_LABEL[wxKind(f.current.weatherCode)]}${f.current.windKmh != null ? ` · ${Math.round(f.current.windKmh)} km/h` : ''}`)}
    </div>`;

  const outlook = storms.length
    ? `<ul class="storms">${storms
        .map(
          (s) => `<li><span class="storm-dot c-${s.color}"></span>
            <div class="storm-main">
              <b>${relDay(s.start, today)} ${monthDay(s.start)}${s.end !== s.start ? ` – ${relDay(s.end, today)} ${monthDay(s.end)}` : ''}</b>
              <span class="muted sm">${s.endIdx - s.startIdx + 1} day${s.endIdx === s.startIdx ? '' : 's'} · ${stormPowder(f, s.startIdx, s.endIdx)}</span>
            </div>
            <span class="storm-amt t-${s.color}">${cm(s.totalCm)} cm</span></li>`,
        )
        .join('')}</ul>`
    : `<p class="muted">No significant snow (≥ 5 cm) in the next 15 days.</p>`;

  const now = new Date();
  const nowKey = `${today}T${String(now.getHours()).padStart(2, '0')}:00`;
  const nowIdx = Math.max(0, f.hourly.findIndex((x) => x.time === nowKey));
  const hourly = f.hourly.slice(nowIdx, nowIdx + 72);

  const avy = state.avalanche.get(r.id);

  const rows = f.days
    .slice(0, 15)
    .map((d) => {
      const c = barColor(d);
      const pq = bestPowder(powderQuality(f.hourly, d.date));
      return `<tr>
        <td class="d"><b>${relDay(d.date, today)}</b> <span class="muted">${monthDay(d.date)}</span></td>
        <td class="wx" title="${WX_LABEL[wxKind(d.weatherCode)]}">${wxIcon(d.weatherCode, 20)}</td>
        <td class="num">${temp(d.tMaxC)} <span class="muted">${temp(d.tMinC)}</span></td>
        <td class="num snow"><span class="t-${c}">${cm(d.snowCm)}</span>${d.snowMaxCm - d.snowMinCm >= 1 ? ` <span class="muted rng">${cm(d.snowMinCm)}–${cm(d.snowMaxCm)}</span>` : ''}</td>
        <td>${c === 'none' ? '<span class="muted">—</span>' : `<span class="pill bg-${c}">${c === 'purple' ? 'Mixed' : c === 'orange' ? '15 cm+' : 'Snow'}</span>`}</td>
        <td>${pq ? `<span class="pill pqbg-${pq}">${POWDER_LABEL[pq]}</span>` : '–'}</td>
        <td class="num">${d.rainMm >= 0.5 ? `${d.rainMm.toFixed(1)}` : '<span class="muted">–</span>'}</td>
        <td>${windCell(d.windMaxKmh, d.gustMaxKmh)}</td>
        <td class="num">${d.freezingLevelM != null ? elev(Math.round(d.freezingLevelM / 50) * 50) : '–'}</td>
        <td class="num">${d.precipProb != null ? `${Math.round(d.precipProb)}%` : '–'}</td>
        <td class="num">${d.sunshineH != null ? `${d.sunshineH.toFixed(0)} h` : '–'}</td>
      </tr>`;
    })
    .join('');

  // per-model totals per window (null when the model doesn't cover the whole window)
  const win = [
    [0, 5],
    [5, 10],
    [10, 15],
  ];
  const modelRows = f.perModel
    .map((m) => {
      const cells = win.map(([a, b]) => {
        const vals = m.days.slice(a, b);
        if (vals.length < b - a || vals.some((v) => v == null)) {
          const got = vals.filter((v): v is number => v != null);
          return got.length
            ? `<td class="num muted" title="covers ${got.length} of ${b - a} days">${cm(got.reduce((x, y) => x + y, 0))}*</td>`
            : '<td class="num muted">–</td>';
        }
        return `<td class="num">${cm((vals as number[]).reduce((x, y) => x + y, 0))}</td>`;
      });
      return `<tr><td>${m.name}</td>${cells.join('')}</tr>`;
    })
    .join('');

  const webcamUrl = `https://duckduckgo.com/?q=${encodeURIComponent(`${r.name} webcam`)}`;
  const mapUrl = `https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lon}#map=13/${r.lat}/${r.lon}`;

  return `
    ${avyBanner(avy, today)}
    ${stats}

    <div class="panel">
      <div class="panel-head"><h2>Snow Totals</h2>${legendHTML()}</div>
      ${dailyBars(f.days.slice(0, 15), { scaleMax: scale, heightPx: 110, showValues: true, past: f.pastDays })}
    </div>

    <div class="panel">
      <div class="panel-head"><h2>Powder</h2>${powderLegendHTML()}</div>
      <p class="muted sm panel-note">Three bars per day: first chair → morning, midday, afternoon → last chair. Rated from fresh snow since 16:00 the evening before, snow density, wind, temperature, rain and the prior 3 days' snow. Tap or hover a day for the reasons.</p>
      ${powderStrip(f, f.days.slice(0, 15), { past: f.pastDays })}
    </div>

    <div class="panel">
      <div class="panel-head"><h2>Wind</h2>${windLegendHTML()}</div>
      <p class="muted sm panel-note">Bar = strongest gust, inner bar = strongest average wind at ${elev(r.forecastElevation)}; dashed line = 60 km/h gusts, where lifts start to slow or pause. Ridges are usually windier. Tap a day for the numbers.</p>
      ${windStrip(f.days.slice(0, 15), { past: f.pastDays })}
    </div>

    <div class="grid-2">
      ${avyPanel(avy, today)}
      <div class="panel">
        <div class="panel-head"><h2>Upcoming snow</h2><span class="muted sm">next 15 days</span></div>
        ${outlook}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>Next 72 hours</h2><span class="muted sm">snowfall (bars, cm/h) · temperature at ${elev(r.forecastElevation)} (line)</span></div>
      <div class="chart-scroll">${hourlyChart(hourly)}</div>
    </div>

    <div class="grid-2 wide-left">
      <div class="panel">
        <div class="panel-head"><h2>Daily forecast</h2><span class="muted sm">day 6–18 · night 18–6</span></div>
        ${periodTable(f.periods, f.hourly, today)}
        <p class="muted sm panel-note">Snow ratio = cm of snow per cm of water: 8:1 is wet and heavy, 15:1 and up is light, dry powder. The range is where the models (and from day 8 the ensemble) mostly agree; tap a bar for details.</p>
      </div>
      <div class="side-stack">
      <div class="panel">
        <div class="panel-head"><h2>Base depth</h2><span class="muted sm">override the model with a reported value</span></div>
        <p class="muted sm">Modeled depth at ${elev(r.forecastElevation)} is <b>${Math.round(f.currentSnowDepthM * 100)} cm</b>. Resorts report measured depths — enter one to use it everywhere.</p>
        ${baseEditor}
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Model comparison</h2><span class="muted sm">new snow, cm</span></div>
        <table class="models">
          <thead><tr><th>Model</th><th class="num">1-5</th><th class="num">6-10</th><th class="num">11-15</th></tr></thead>
          <tbody>${modelRows}
            ${f.ensMembers.length ? `<tr><td>ECMWF ensemble <span class="muted">(${f.ensMembers.length})</span></td>${win.map(([a, b]) => (a < 5 ? '<td class="num muted">–</td>' : `<td class="num">${cm(f.ensMembers.reduce((acc, m) => acc + m.slice(a, b).reduce((x, y) => x + y, 0), 0) / f.ensMembers.length)}</td>`)).join('')}</tr>` : ''}
            <tr class="blend"><td>Blend</td>${snow.windows.map((w) => `<td class="num">${cm(w.newSnowCm)}</td>`).join('')}</tr>
          </tbody>
        </table>
        <p class="muted sm">* partial window — the model doesn't reach that far. Days 1–7 average whichever models cover each day; from day 8 the ECMWF ensemble mean fades in (fully from day 11) to rescale the amount, while timing comes from the models above.</p>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>About this forecast</h2></div>
        <ul class="facts">
          <li>${icon.mountain()} Forecast point ${r.lat.toFixed(3)}, ${r.lon.toFixed(3)} at <b>${elev(r.forecastElevation)}</b></li>
          <li>${icon.freezing()} Snow amounts use a temperature-based snow-to-liquid ratio (8:1 at 0 °C, 16:1 at −10 °C)</li>
          <li>${icon.refresh(14)} Updated ${ago(f.fetchedAt)} · next 15 days total <b>${cm(next15)} cm</b></li>
        </ul>
        <div class="links">
          <a class="btn sm" href="${webcamUrl}" target="_blank" rel="noopener">${icon.camera()} Webcams ${icon.external(12)}</a>
          <a class="btn sm" href="${mapUrl}" target="_blank" rel="noopener">${icon.mountain(16)} Map ${icon.external(12)}</a>
          ${r.custom ? `<button class="btn sm danger" data-action="delete-custom" data-id="${r.id}">${icon.trash()} Delete location</button>` : ''}
        </div>
      </div>
      </div>
    </div>

    <details class="panel more-days">
      <summary><h2>Daily details</h2><span class="muted sm">rain, wind, freezing level, sun</span></summary>
      <div class="table-scroll"><table class="daily">
        <thead><tr><th>Day</th><th></th><th class="num">Hi / Lo</th><th class="num">Snow cm <span class="muted">range</span></th><th>Type</th><th>Powder</th><th class="num">Rain mm</th><th>Wind</th><th class="num">0° line</th><th class="num">Precip</th><th class="num">Sun</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </details>`;
}

/** "Great Fri morning" for a storm (its days + the morning after). */
function stormPowder(f: ResortForecast, startIdx: number, endIdx: number): string {
  const order = { excellent: 3, good: 2, okay: 1 } as const;
  let best: { r: 'excellent' | 'good' | 'okay'; date: string; part: string } | null = null;
  for (let k = startIdx; k <= Math.min(endIdx + 1, f.days.length - 1); k++) {
    for (const p of powderQuality(f.hourly, f.days[k].date) ?? []) {
      if (!best || order[p.rating] > order[best.r]) best = { r: p.rating, date: f.days[k].date, part: p.label };
    }
  }
  if (!best || best.r === 'okay') return 'powder: okay';
  return `<span class="pq-text-${best.r}">${POWDER_LABEL[best.r]}</span> ${relDay(best.date, f.days[0].date)} ${best.part.toLowerCase()}`;
}

