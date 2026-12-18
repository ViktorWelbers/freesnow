import { state } from '../state';
import { allResorts, isFavorite } from '../storage';
import type { Resort } from '../resorts';
import { elev, esc, flagTile, resortMeta } from '../ui/format';
import { icon } from '../ui/icons';

/** Suggested forecast elevation for a searched place: ~500 m above the village. */
export const suggestElevation = (m: number) => Math.round((m + 500) / 50) * 50;

export function exploreView(): string {
  const e = state.explore;

  let results = '';
  if (e.status === 'loading') results = '<div class="muted pad">Searching…</div>';
  else if (e.status === 'error') results = `<div class="card-error pad">${esc(e.error)}</div>`;
  else if (e.status === 'done' && !e.results.length) results = '<div class="muted pad">No places found.</div>';
  else if (e.results.length) {
    results = `<ul class="results">${e.results
      .map((p) => {
        const sel = e.selected?.id === p.id;
        const form = sel
          ? `<form class="add-form" data-form="add">
              <label>Name <input name="name" value="${esc(p.name)}" required maxlength="60"/></label>
              <label>Forecast elevation (m)
                <input name="elev" type="number" min="0" max="4800" step="10" value="${e.suggested?.elevation ?? suggestElevation(p.elevation)}" oninput="this.dataset.touched='1'" required/>
              </label>
              <p class="muted sm">The village sits at ${elev(p.elevation)}. Pick the mid-mountain of the ski area — valley-level forecasts under-report snow and over-report rain. <span data-hint="terrain">${e.suggested ? `Suggested from the terrain around it (high ground up to about ${e.suggested.highM.toLocaleString('en')} m).` : 'Checking the terrain…'}</span></p>
              <div class="row"><button class="btn primary" type="submit">${icon.star(16, true)} Add to favorites</button>
              <button class="btn ghost" type="button" data-action="pick" data-pid="">Cancel</button></div>
            </form>`
          : '';
        return `<li class="${sel ? 'sel' : ''}">
            <button class="result" data-action="pick" data-pid="${p.id}">
              ${flagTile(p.countryCode)}
              <span class="r-main"><b>${esc(p.name)}</b><span class="muted">${[p.region, p.country].filter(Boolean).map(esc).join(' • ')}</span></span>
              <span class="r-elev muted">${elev(p.elevation)}</span>
              ${icon.chevron()}
            </button>${form}</li>`;
      })
      .join('')}</ul>`;
  }

  const row = (r: Resort) => {
    const fav = isFavorite(r.id);
    return `<li>
        <a class="result" href="#/resort/${encodeURIComponent(r.id)}">
          ${flagTile(r.countryCode)}
          <span class="r-main"><b>${esc(r.name)}</b><span class="muted">${resortMeta(r)}</span></span>
        </a>
        <button class="icon-btn star${fav ? ' on' : ''}" data-action="fav" data-id="${r.id}" title="${fav ? 'Remove from' : 'Add to'} favorites">${icon.star(18, fav)}</button>
      </li>`;
  };
  // Yours: favorites + places you added. Suggestions: built-in resorts not picked yet.
  const all = allResorts();
  const mine = all.filter((r) => r.custom || isFavorite(r.id));
  const suggested = all.filter((r) => !r.custom && !isFavorite(r.id));

  return `<section class="page">
      <div class="page-head"><div><h1>Explore</h1><p class="sub">Add any ski area by searching for its village or mountain.</p></div></div>
      <form class="search" data-form="search">
        ${icon.search()}
        <input name="q" type="search" placeholder="Search places, e.g. Laax, Davos, Lech…" value="${esc(e.query)}" autocomplete="off" autofocus/>
        <button class="btn primary" type="submit">Search</button>
      </form>
      ${results}
      ${mine.length ? `<h2 class="section-title">Your locations</h2><ul class="results known">${mine.map(row).join('')}</ul>` : ''}
      ${suggested.length ? `<h2 class="section-title">Suggested resorts</h2><ul class="results known">${suggested.map(row).join('')}</ul>` : ''}
    </section>`;
}
