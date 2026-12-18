// Live smoke test: fetch → blend → bar colours → windows → powder quality.
import { fetchForecast } from '../src/api';
import { barColor, bestPowder, computeSnow, powderQuality } from '../src/snow';
import { BUILTIN_RESORTS } from '../src/resorts';

const m = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  get length() { return m.size; },
  key: (i: number) => [...m.keys()][i] ?? null,
  getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
  setItem: (k: string, v: string) => void m.set(k, v),
  removeItem: (k: string) => void m.delete(k),
};
const C = { blue: 'b', orange: 'O', purple: 'p', none: '.' } as const;
const P = { excellent: 'E', good: 'G', okay: '.' } as const;

for (const r of BUILTIN_RESORTS) {
  try {
    const f = await fetchForecast(r);
    const s = computeSnow(f);
    console.log(`\n== ${r.name} @${r.forecastElevation} m (base ${r.baseElevation}) | depth ${s.baseDepthCm.toFixed(0)} cm | ens members ${f.ensMembers.length}`);
    console.log('  windows:', s.windows.map((w) => `${w.newSnowCm.toFixed(0)} cm ${w.color} [${w.rangeMinCm.toFixed(0)}–${w.rangeMaxCm.toFixed(0)}${w.rangeFromEnsemble ? ' ens' : ''}]`).join(' | '));
    console.log('  dates:  ', f.days.slice(0, 15).map((d) => d.date.slice(8)).join(' '));
    console.log('  colors: ', f.days.slice(0, 15).map((d) => ` ${C[barColor(d)]}`).join(' '));
    console.log('  cm:     ', f.days.slice(0, 15).map((d) => String(Math.round(d.snowCm)).padStart(2)).join(' '));
    console.log('  powder: ', f.days.slice(0, 15).map((d) => { const p = powderQuality(f.hourly, d.date); return p ? p.map((x) => P[x.rating]).join('') : '---'; }).join(''));
    void bestPowder;
  } catch (e) {
    console.log(r.name, 'FAIL', (e as Error).stack);
  }
}
