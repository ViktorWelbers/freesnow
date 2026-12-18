import { BUILTIN_RESORTS, type Resort } from './resorts';

const FAV_KEY = 'fos:favorites';
const CUSTOM_KEY = 'fos:custom-resorts';
const DEPTH_KEY = 'fos:depth-overrides';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // best-effort
  }
}

/* ---------------- resorts (built-in + user-added) ---------------- */

export function getCustomResorts(): Resort[] {
  return read<Resort[]>(CUSTOM_KEY, []).map((r) => ({ ...r, custom: true }));
}

export function allResorts(): Resort[] {
  return [...BUILTIN_RESORTS, ...getCustomResorts()];
}

export function findResort(id: string): Resort | undefined {
  return allResorts().find((r) => r.id === id);
}

export function saveCustomResort(r: Resort): void {
  const list = read<Resort[]>(CUSTOM_KEY, []).filter((x) => x.id !== r.id);
  write(CUSTOM_KEY, [...list, { ...r, custom: true }]);
}

export function deleteCustomResort(id: string): void {
  write(CUSTOM_KEY, read<Resort[]>(CUSTOM_KEY, []).filter((x) => x.id !== id));
  setFavorites(getFavorites().filter((x) => x !== id));
}

/* ---------------- favorites (ordered) ---------------- */

/** Ordered favorite ids. Unknown ids are dropped; defaults to all built-ins. */
export function getFavorites(): string[] {
  const stored = read<string[] | null>(FAV_KEY, null);
  if (!stored) return BUILTIN_RESORTS.map((r) => r.id);
  const valid = new Set(allResorts().map((r) => r.id));
  return stored.filter((id) => valid.has(id));
}

export function setFavorites(ids: string[]): void {
  write(FAV_KEY, ids);
}

export function isFavorite(id: string): boolean {
  return getFavorites().includes(id);
}

export function toggleFavorite(id: string): void {
  const f = getFavorites();
  setFavorites(f.includes(id) ? f.filter((x) => x !== id) : [...f, id]);
}

export function moveFavorite(id: string, delta: -1 | 1): void {
  const f = getFavorites();
  const i = f.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= f.length) return;
  [f[i], f[j]] = [f[j], f[i]];
  setFavorites(f);
}

/* ---------------- manual base-depth overrides ---------------- */

export interface DepthOverride {
  cm: number;
  /** epoch ms when the user entered it */
  setAt: number;
}

export function getDepthOverride(id: string): DepthOverride | null {
  return read<Record<string, DepthOverride>>(DEPTH_KEY, {})[id] ?? null;
}

export function setDepthOverride(id: string, cm: number | null): void {
  const all = read<Record<string, DepthOverride>>(DEPTH_KEY, {});
  if (cm == null) delete all[id];
  else all[id] = { cm, setAt: Date.now() };
  write(DEPTH_KEY, all);
}
