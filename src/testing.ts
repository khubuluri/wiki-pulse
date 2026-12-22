import { RecentChange } from './app/services/recent-change';

export function recentChange(overrides: Partial<RecentChange> = {}): RecentChange {
  return {
    meta: { id: 'event-1', domain: 'en.wikipedia.org', dt: '2026-12-22T15:00:00Z' },
    wiki: 'enwiki',
    type: 'edit',
    namespace: 0,
    bot: false,
    title: 'Tbilisi',
    title_url: 'https://en.wikipedia.org/wiki/Tbilisi',
    ...overrides,
  };
}

/** Stands in for the browser's EventSource. */
export class FakeEventSource {
  static last: FakeEventSource;

  onopen?: () => void;
  onerror?: () => void;
  onmessage?: (event: { data: string }) => void;
  closed = false;

  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }

  send(change: RecentChange): void {
    this.onmessage?.({ data: JSON.stringify(change) });
  }

  sendEdit(title: string, id = title): void {
    this.send(recentChange({ title, meta: { id, dt: '2026-12-22T15:00:00Z' } }));
  }

  close(): void {
    this.closed = true;
  }
}
