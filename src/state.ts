import type { Observed } from './observed';
import type { Place, ResortForecast } from './api';
import type { AvyInfo } from './avalanche';

export type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; forecast: ResortForecast };

export type Tab = 'summary' | 'powder' | 'weather';

const TAB_KEY = 'fos:tab';

export const state = {
  forecasts: new Map<string, Load>(),
  /** Avalanche danger per resort: undefined = loading, null = no bulletin region. */
  avalanche: new Map<string, AvyInfo | null>(),
  /** Measured snow from nearby stations (resort page only). */
  observed: new Map<string, Observed | null>(),
  tab: ((): Tab => {
    try {
      const t = localStorage.getItem(TAB_KEY);
      return t === 'weather' || t === 'powder' ? t : 'summary';
    } catch {
      return 'summary';
    }
  })(),
  editing: false,
  refreshing: false,
  explore: {
    query: '',
    status: 'idle' as 'idle' | 'loading' | 'error' | 'done',
    error: '',
    results: [] as Place[],
    selected: null as Place | null,
    /** Terrain-based elevation suggestion for the selected place (null while loading / failed). */
    suggested: null as { elevation: number; highM: number } | null,
  },
};

export function setTab(t: Tab): void {
  state.tab = t;
  try {
    localStorage.setItem(TAB_KEY, t);
  } catch {
    /* ignore */
  }
}
