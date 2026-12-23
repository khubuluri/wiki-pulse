import { LanguageCode } from './app/models/language';
import { RecentChange } from './app/services/recent-change';

export function recentChange(overrides: Partial<RecentChange> = {}): RecentChange {
  return {
    meta: { domain: 'en.wikipedia.org' },
    timestamp: Date.parse('2026-12-22T15:00:00Z') / 1000,
    wiki: 'enwiki',
    type: 'edit',
    namespace: 0,
    bot: false,
    user: 'Example username',
    revision: { new: 1 },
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
  private sent = 0;

  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }

  send(change: RecentChange): void {
    this.onmessage?.({ data: JSON.stringify(change) });
  }

  sendEdit(title: string, language: LanguageCode = 'en', user = 'Example username'): void {
    this.send(
      recentChange({
        title,
        user,
        wiki: `${language}wiki`,
        revision: { new: ++this.sent },
      }),
    );
  }

  close(): void {
    this.closed = true;
  }
}
