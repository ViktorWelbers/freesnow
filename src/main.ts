import './style.css';
import { fetchObserved } from './observed';
import { fetchForecast, searchPlaces, suggestForecastElevation } from './api';
import { fetchAvalanche } from './avalanche';
import type { Resort } from './resorts';
import { setTab, state, type Tab } from './state';
import {
  ackAvalanche,
  hasAckedAvalanche,
  deleteCustomResort,
  findResort,
  getFavorites,
  moveFavorite,
  saveCustomResort,
  setDepthOverride,
  toggleFavorite,
} from './storage';
import { icon } from './ui/icons';
import { detailView } from './views/detail';
import { exploreView } from './views/explore';
import { favoritesView } from './views/favorites';
import { termsView } from './views/terms';
import { welcomeDialog } from './views/welcome';

const app = document.querySelector<HTMLDivElement>('#app')!;
let lastUpdated: number | null = null;

/* Android/desktop Chrome: offer "Install app" when the browser says we're installable. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}
let installPrompt: InstallPrompt | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  render();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  render();
});

/* ---------------- routing ---------------- */

type Route = { name: 'favorites' } | { name: 'resort'; id: string } | { name: 'explore' } | { name: 'terms' };

function route(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  if (h.startsWith('resort/')) return { name: 'resort', id: decodeURIComponent(h.slice(7)) };
  if (h === 'explore') return { name: 'explore' };
  if (h === 'terms') return { name: 'terms' };
  const tab = /[?&]tab=(summary|powder|weather)/.exec(h)?.[1] as Tab | undefined;
  if (tab && tab !== state.tab) setTab(tab);
  return { name: 'favorites' };
}

function favoriteResorts(): Resort[] {
  return getFavorites()
    .map((id) => findResort(id))
    .filter((r): r is Resort => !!r);
}

/* ---------------- data ---------------- */

async function load(resorts: Resort[], force = false): Promise<void> {
  const todo = resorts.filter((r) => force || state.forecasts.get(r.id)?.status !== 'ready');
  void loadAvalanche(resorts, force);
  void loadObserved(resorts, force);
  if (!todo.length) return;
  for (const r of todo) if (!state.forecasts.has(r.id) || force) state.forecasts.set(r.id, { status: 'loading' });
  render();
  await Promise.all(
    todo.map(async (r) => {
      try {
        const forecast = await fetchForecast(r, { force });
        state.forecasts.set(r.id, { status: 'ready', forecast });
        lastUpdated = Math.max(lastUpdated ?? 0, forecast.fetchedAt);
      } catch (e) {
        state.forecasts.set(r.id, { status: 'error', message: (e as Error).message });
      }
      render(); // progressive: each card appears as soon as it's ready
    }),
  );
}

async function loadObserved(resorts: Resort[], force: boolean): Promise<void> {
  if (route().name !== 'resort') return;
  await Promise.all(
    resorts.map(async (r) => {
      if (!force && state.observed.has(r.id)) return;
      try {
        state.observed.set(r.id, await fetchObserved(r));
      } catch {
        state.observed.set(r.id, null);
      }
      render();
    }),
  );
}

async function loadAvalanche(resorts: Resort[], force: boolean): Promise<void> {
  const details = route().name === 'resort';
  await Promise.all(
    resorts.map(async (r) => {
      const have = state.avalanche.get(r.id);
      if (!force && have !== undefined && (!details || have === null || have.bulletin || !have.current)) return;
      try {
        state.avalanche.set(r.id, await fetchAvalanche(r, { details, force }));
      } catch {
        state.avalanche.set(r.id, null);
      }
      render();
    }),
  );
}

/* ---------------- rendering ---------------- */

function shell(content: string, active: Route['name']): string {
  const nav = (href: string, name: Route['name'], label: string, ico: string) =>
    `<a class="nav-link${active === name ? ' on' : ''}" href="${href}">${ico}<span>${label}</span></a>`;
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <a class="brand" href="#/">${icon.logo()}<span>Free<b>Snow</b></span></a>
        <nav class="nav">
          ${nav('#/', 'favorites', 'Favorites', icon.star(18))}
          ${nav('#/explore', 'explore', 'Explore', icon.search(18))}
          ${installPrompt ? `<button class="nav-link install" data-action="install">${icon.download(18)}<span>Install</span></button>` : ''}
        </nav>
      </div>
    </header>
    <main>${content}</main>
    <footer class="foot">
      Forecast data <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, avalanche danger <a href="https://www.avalanches.org/" target="_blank" rel="noopener">EAWS</a>, stations <a href="https://lawinen.report/weather/stations" target="_blank" rel="noopener">LWD Tirol</a>
      (ECMWF, GFS, ICON, UKMO, Météo-France, GEM blend). Snow quality and totals are model estimates.
      Not for avalanche or safety decisions. <a href="#/terms">Terms &amp; disclaimer</a>
    </footer>`;
}

function render(): void {
  const r = route();
  const scrollY = window.scrollY;
  const focusedName = (document.activeElement as HTMLInputElement | null)?.name;
  let content: string;
  if (r.name === 'resort') content = detailView(findResort(r.id));
  else if (r.name === 'explore') content = exploreView();
  else if (r.name === 'terms') content = termsView();
  else content = favoritesView(favoriteResorts(), lastUpdated);
  const gate = !hasAckedAvalanche() && r.name !== 'terms';
  app.innerHTML = shell(content, r.name === 'resort' ? 'favorites' : r.name) + (gate ? welcomeDialog() : '');
  document.body.classList.toggle('modal-open', gate);
  window.scrollTo(0, scrollY);
  if (focusedName) app.querySelector<HTMLInputElement>(`input[name="${focusedName}"]`)?.focus();
}

function onRoute(): void {
  const r = route();
  state.editing = false;
  if (r.name === 'resort') {
    const res = findResort(r.id);
    document.title = res ? `${res.name} · FreeSnow` : 'FreeSnow';
    render();
    window.scrollTo(0, 0);
    if (res) void load([res]);
  } else {
    document.title = r.name === 'explore' ? 'Explore · FreeSnow' : r.name === 'terms' ? 'Terms · FreeSnow' : 'FreeSnow';
    render();
    window.scrollTo(0, 0);
    if (r.name === 'favorites') void load(favoriteResorts());
  }
}

/* ---------------- events ---------------- */

/*
 * Tooltips ([data-tip]) are centered above their element. Near the screen edge
 * that pushes them off-screen, so anchor them to the left/right edge instead.
 */
function placeTip(e: Event): void {
  const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-tip]');
  if (!el) return;
  const r = el.getBoundingClientRect();
  const half = Math.min(240, window.innerWidth - 24) / 2 + 8;
  const mid = r.left + r.width / 2;
  el.classList.toggle('tip-l', mid - half < 0);
  el.classList.toggle('tip-r', mid + half > window.innerWidth);
}
for (const ev of ['pointerover', 'pointerdown', 'focusin']) app.addEventListener(ev, placeTip, true);

app.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!el) return;
  const { action, id } = el.dataset;
  e.preventDefault();
  e.stopPropagation();

  switch (action) {
    case 'tab':
      setTab(el.dataset.tab as Tab);
      render();
      break;
    case 'edit':
      state.editing = !state.editing;
      render();
      break;
    case 'refresh': {
      state.refreshing = true;
      render();
      void load(route().name === 'resort' ? [findResort((route() as { id: string }).id)!] : favoriteResorts(), true).finally(() => {
        state.refreshing = false;
        render();
      });
      break;
    }
    case 'move':
      moveFavorite(id!, Number(el.dataset.dir) as -1 | 1);
      render();
      break;
    case 'unfav':
    case 'fav':
      toggleFavorite(id!);
      render();
      break;
    case 'retry': {
      const r = findResort(id!);
      if (r) void load([r], true);
      break;
    }
    case 'install':
      void installPrompt?.prompt().finally(() => {
        installPrompt = null;
        render();
      });
      break;
    case 'ack-avy':
      ackAvalanche();
      render();
      break;
    case 'scroll-avy':
      document.getElementById('avalanche')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      break;
    case 'clear-depth':
      setDepthOverride(id!, null);
      render();
      break;
    case 'delete-custom':
      deleteCustomResort(id!);
      location.hash = '#/';
      break;
    case 'pick': {
      const pid = Number(el.dataset.pid);
      const sel = state.explore.results.find((p) => p.id === pid) ?? null;
      state.explore.selected = sel;
      state.explore.suggested = null;
      render();
      if (sel)
        void suggestForecastElevation(sel.lat, sel.lon, sel.elevation).then((s) => {
          if (state.explore.selected !== sel || !s) return;
          state.explore.suggested = s;
          const input = app.querySelector<HTMLInputElement>('form[data-form="add"] input[name="elev"]');
          // Only replace the number if the user hasn't typed their own.
          if (input && input.dataset.touched !== '1') input.value = String(s.elevation);
          const hint = app.querySelector<HTMLElement>('[data-hint="terrain"]');
          if (hint) hint.textContent = `Suggested from the terrain around it (high ground up to about ${s.highM.toLocaleString('en')} m).`;
        });
      break;
    }
    case 'set-elev': {
      const r = findResort(id!);
      const input = app.querySelector<HTMLInputElement>(`input[name="fc-elev"][data-id="${id}"]`);
      const v = Number(input?.value);
      if (r?.custom && Number.isFinite(v) && v > 0 && v < 5000) {
        saveCustomResort({ ...r, forecastElevation: Math.round(v) });
        state.forecasts.delete(r.id);
        void load([findResort(r.id)!], true);
      }
      break;
    }
  }
});

app.addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement;
  e.preventDefault();
  const data = new FormData(form);

  switch (form.dataset.form) {
    case 'search': {
      const q = String(data.get('q') ?? '').trim();
      if (q.length < 2) return;
      const ex = state.explore;
      ex.query = q;
      ex.status = 'loading';
      ex.selected = null;
      render();
      searchPlaces(q)
        .then((res) => {
          ex.results = res;
          ex.status = 'done';
        })
        .catch((err: Error) => {
          ex.status = 'error';
          ex.error = err.message;
        })
        .finally(render);
      break;
    }
    case 'add': {
      const p = state.explore.selected;
      if (!p) return;
      const name = String(data.get('name') ?? p.name).trim() || p.name;
      const elevation = Number(data.get('elev'));
      const resort: Resort = {
        id: `custom-${p.id}`,
        name,
        region: p.region,
        country: p.country,
        countryCode: p.countryCode,
        lat: Math.round(p.lat * 1e4) / 1e4,
        lon: Math.round(p.lon * 1e4) / 1e4,
        forecastElevation: Number.isFinite(elevation) && elevation > 0 ? elevation : p.elevation,
        baseElevation: Math.round(p.elevation),
        custom: true,
      };
      saveCustomResort(resort);
      if (!getFavorites().includes(resort.id)) toggleFavorite(resort.id);
      state.forecasts.delete(resort.id);
      state.explore.selected = null;
      location.hash = `#/resort/${encodeURIComponent(resort.id)}`;
      break;
    }
    case 'depth': {
      const v = Number(data.get('cm'));
      if (!Number.isFinite(v) || v < 0 || String(data.get('cm')).trim() === '') return;
      setDepthOverride(form.dataset.id!, Math.round(v));
      render();
      break;
    }
  }
});

window.addEventListener('hashchange', onRoute);
onRoute();

// Installable / offline (production only — the dev server has no stable assets).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('./sw.js');
}
