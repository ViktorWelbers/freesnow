import { fetchForecast } from '../src/api';
import { BUILTIN_RESORTS } from '../src/resorts';

let sets = 0;
const m = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  get length() { return m.size; },
  key: (i: number) => [...m.keys()][i] ?? null,
  getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
  setItem: (k: string, v: string) => { sets++; m.set(k, v); },
  removeItem: (k: string) => void m.delete(k),
};
m.set('fos:cache:' + BUILTIN_RESORTS[0].id, '{"old":true}'); // legacy entry, should be cleaned
const r = BUILTIN_RESORTS[0];
let t = Date.now(); const a = await fetchForecast(r); const first = Date.now() - t;
t = Date.now(); const b = await fetchForecast(r); const second = Date.now() - t;
console.log(`first ${first}ms | second ${second}ms | same ${JSON.stringify(a.days) === JSON.stringify(b.days)} | sets ${sets} | keys ${[...m.keys()].join(', ')} | size ${(m.get([...m.keys()][0])!.length / 1024).toFixed(0)} KB`);
