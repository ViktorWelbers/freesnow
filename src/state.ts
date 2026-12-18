import type { Place, ResortForecast } from './api';
import type { AvyInfo } from './avalanche';

export type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; forecast: ResortForecast };

export type Tab = 'summary' | 'forecast' | 'powder' | 'weather';

const TAB_KEY = 'fos:tab';

export const state = {
  forecasts: new Map<string, Load>(),
  /** Avalanche danger per resort: undefined = loading, null = no bulletin region. */
  avalanche: new Map<string, AvyInfo | null>(),
  tab: ((): Tab => {
    try {
      const t = localStorage.getItem(TAB_KEY);
      return t === 'forecast' || t === 'weather' || t === 'powder' ? t : 'summary';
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
