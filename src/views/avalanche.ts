import { DANGER_LABEL, PROBLEM_LABEL, type AvyBulletin, type AvyInfo, type DangerLevel, type DayDanger } from '../avalanche';
import { esc, relDay, weekdayShort } from '../ui/format';
import { icon } from '../ui/icons';

/** EAWS-style square with the level number. */
export function avyBadge(level: DangerLevel, size: 'sm' | 'md' | 'lg' = 'sm'): string {
  return `<span class="avy-badge l${level} ${size}">${level || '–'}</span>`;
}

function dayLabel(d: DayDanger, today: string): string {
  const r = relDay(d.date, today);
  return r === 'Today' || r === 'Tomorrow' ? r : weekdayShort(d.date);
}

/** Card header chip: the bulletin in force now. */
export function avyChip(a: AvyInfo | null | undefined, today: string): string {
  if (!a?.current || !a.current.max) return '';
  const d = a.current;
  const split = d.high !== d.low ? ` (${d.high} above / ${d.low} below the elevation line)` : '';
  return `<span class="avy-chip" title="Avalanche danger ${dayLabel(d, today).toLowerCase()}: ${d.max} – ${DANGER_LABEL[d.max]}${split}">${avyBadge(d.max)}<span class="avy-chip-label">${DANGER_LABEL[d.max]}</span></span>`;
}

/** Banner at the top of the detail page: the danger in force now. */
export function avyBanner(a: AvyInfo | null | undefined, today: string): string {
  if (!a?.current || !a.current.max) return '';
  const d = a.current;
  const next = d === a.today ? a.tomorrow : null;
  return `<a class="avy-banner l${d.max}" href="#avalanche" data-action="scroll-avy">
      ${avyBadge(d.max, 'md')}
      <span><b>${DANGER_LABEL[d.max]} avalanche danger</b> ${dayLabel(d, today).toLowerCase()}${d.high !== d.low ? ` · ${d.low} below / ${d.high} above the elevation line` : ''}${next?.max ? ` · tomorrow ${next.max} – ${DANGER_LABEL[next.max]}` : ''}</span>
      <span class="avy-banner-more">Details ${icon.down(14)}</span>
    </a>`;
}

const ASPECTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** Compass rose with the problem's aspects filled. */
function aspectRose(aspects: string[], size = 44): string {
  const c = size / 2;
  const r = c - 1;
  const sectors = ASPECTS.map((a, i) => {
    const a0 = ((i * 45 - 22.5 - 90) * Math.PI) / 180;
    const a1 = ((i * 45 + 22.5 - 90) * Math.PI) / 180;
    const p = (ang: number) => `${(c + r * Math.cos(ang)).toFixed(1)},${(c + r * Math.sin(ang)).toFixed(1)}`;
    return `<path d="M${c},${c} L${p(a0)} A${r},${r} 0 0 1 ${p(a1)} Z" class="${aspects.includes(a) ? 'on' : ''}"/>`;
  }).join('');
  return `<svg class="rose" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-label="Aspects: ${aspects.join(', ') || 'all'}">${sectors}<text x="${c}" y="9" text-anchor="middle">N</text></svg>`;
}

/** Escaped text with its line breaks kept. */
const paras = (t: string) => esc(t).replace(/\n/g, '<br>');

/** Danger per elevation band, with aspects and morning/afternoon when the bulletin gives them. */
function bandsHTML(b: AvyBulletin | null): string {
  if (!b?.bands.length) return '';
  const withAspects = b.bands.some((x) => x.aspects.length && x.aspects.length < 8);
  const periods = new Set(b.bands.map((x) => x.period));
  if (b.bands.length < 2 && !withAspects) return '';
  const row = (x: AvyBulletin['bands'][number]) =>
    `<span>${avyBadge(x.level)} ${esc(x.elevation)}${x.aspects.length && x.aspects.length < 8 ? ` <span class="muted">· ${esc(x.aspects.join(' '))} slopes</span>` : ''}</span>`;
  if (periods.size > 1) {
    return `<div class="avy-bands periods">${(['earlier', 'later'] as const)
      .map((pd) => {
        const xs = b.bands.filter((x) => x.period === pd || x.period === 'all_day');
        return xs.length ? `<div><span class="avy-sub">${pd === 'earlier' ? 'Morning' : 'Afternoon'}</span>${xs.map(row).join('')}</div>` : '';
      })
      .join('')}</div>`;
  }
  return `<div class="avy-bands">${b.bands.map(row).join('')}</div>`;
}

const PERIOD_TEXT = { all_day: '', earlier: ' · morning', later: ' · afternoon' };

function dayBlock(d: DayDanger | null, today: string): string {
  if (!d) return '';
  return `<div class="avy-day">
      <div class="avy-day-label">${dayLabel(d, today)}</div>
      ${avyBadge(d.max, 'lg')}
      <div class="avy-day-text"><b>${DANGER_LABEL[d.max]}</b>
        ${d.high !== d.low ? `<span class="muted sm">${d.high} above · ${d.low} below the elevation line</span>` : ''}
        ${d.am !== d.pm ? `<span class="muted sm">morning ${d.am} · afternoon ${d.pm}</span>` : ''}
      </div>
    </div>`;
}

/** Detail page panel. */
export function avyPanel(a: AvyInfo | null | undefined, today: string, countryCode = ''): string {
  const head = (extra = '') =>
    `<div class="panel-head"><h2>Avalanche danger</h2>${extra}</div>`;
  if (a === undefined) return `<div class="panel" id="avalanche">${head()}<div class="sk sk-line"></div></div>`;
  if (!a) {
    return `<div class="panel" id="avalanche">${head()}
      <p class="muted">Avalanche danger is only shown for European warning regions. Check the local service for this area.</p>
      ${
        countryCode.toUpperCase() === 'US'
          ? `<a class="btn sm" href="https://avalanche.org/" target="_blank" rel="noopener">US avalanche forecasts (avalanche.org) ${icon.external(12)}</a>`
          : countryCode.toUpperCase() === 'CA'
            ? `<a class="btn sm" href="https://avalanche.ca/" target="_blank" rel="noopener">Avalanche Canada ${icon.external(12)}</a>`
            : `<a class="btn sm" href="https://www.avalanches.org/" target="_blank" rel="noopener">avalanches.org ${icon.external(12)}</a>`
      }</div>`;
  }
  const b = a.bulletin;
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const source = b
    ? `Bulletin published ${fmt(b.published)}, valid until ${fmt(b.validTo)}.`
    : a.current
      ? `Rating for the bulletin valid until 17:00 on ${a.current.date}.`
      : '';
  const days = [a.today, a.tomorrow].filter((d) => d?.max);
  const LANG_NAME: Record<string, string> = { fr: 'French', it: 'Italian', de: 'German', es: 'Spanish', ca: 'Catalan', sl: 'Slovenian' };
  const foreign = b && b.lang !== 'en' ? ` · in ${LANG_NAME[b.lang] ?? b.lang.toUpperCase()} (your browser can translate it)` : '';
  const texts = [
    b?.activity ? `<div class="avy-text"><div class="avy-sub">Danger description${foreign}</div><p lang="${b.lang}">${paras(b.activity)}</p></div>` : '',
    b?.snowpack ? `<div class="avy-text"><div class="avy-sub">Snowpack${foreign}</div><p lang="${b.lang}">${paras(b.snowpack)}</p></div>` : '',
  ].filter(Boolean);
  const problems = b?.problems.filter((p) => p.type !== 'no_distinct_avalanche_problem' && p.type !== 'favourable_situation') ?? [];
  // Two texts: their own row below, side by side. One text (e.g. Swiss bulletins
  // with snowpack only): fill the left column under the danger levels instead.
  const textsBelow = texts.length > 1 || !problems.length;
  return `<div class="panel" id="avalanche">
      ${head(`<span class="muted sm">region ${esc(a.regionId)}</span>`)}
      <div class="avy-body${problems.length ? '' : ' single'}">
      <div class="avy-main">
      ${days.length ? `<div class="avy-days">${days.map((d) => dayBlock(d, today)).join('')}</div>` : '<p class="muted">No bulletin issued right now (outside the season, or not yet published).</p>'}
      ${bandsHTML(b)}
      ${b?.highlights ? `<p class="avy-hl">${esc(b.highlights)}</p>` : ''}
      ${b?.tendency ? `<p class="muted sm">Tendency: ${esc(b.tendency)}</p>` : ''}
      ${textsBelow ? '' : texts.join('')}
      <div class="links">
        <a class="btn sm" href="${a.officialUrl}" target="_blank" rel="noopener">${icon.mountain(16)} Full bulletin ${icon.external(12)}</a>
      </div>
      </div>
      ${
        problems.length
          ? `<div class="avy-problems${problems.some((p) => p.comment) ? ' with-text' : ''}"><div class="avy-sub">Avalanche problems</div>${problems
              .map(
                (p) => `<div class="avy-problem">${aspectRose(p.aspects)}
                  <div><b>${PROBLEM_LABEL[p.type] ?? esc(p.type)}</b>
                  <span class="muted sm">${esc(p.elevation)}${PERIOD_TEXT[p.period] ?? ''}</span>
                  <span class="muted sm">${p.aspects.length === 8 || !p.aspects.length ? 'all aspects' : esc(p.aspects.join(' '))}</span></div>
                  ${p.comment ? `<p class="avy-pc">${paras(p.comment)}</p>` : ''}
                </div>`,
              )
              .join('')}</div>`
          : ''
      }
      </div>
      ${textsBelow ? `<div class="avy-texts">${texts.join('')}</div>` : ''}
      <p class="muted sm avy-src">${source} Unofficial automated summary of the warning service's bulletin (via EAWS) for region ${esc(a.regionId)}. It may be outdated or wrong: always read the full official bulletin. <a href="#/terms">Terms &amp; disclaimer</a></p>
    </div>`;
}
