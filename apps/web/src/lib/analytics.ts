const KEY = 'aih-analytics-events';

export interface AnalyticsEvent {
  name: string;
  at: string;
  meta?: Record<string, string | number>;
}

export function trackEvent(name: string, meta?: Record<string, string | number>): void {
  try {
    const existing = readEvents();
    const next = [{ name, at: new Date().toISOString(), meta }, ...existing].slice(0, 100);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore storage quota */
  }
}

export function readEvents(): AnalyticsEvent[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AnalyticsEvent[]) : [];
  } catch {
    return [];
  }
}
