import { computed, signal } from '@angular/core';
import { Observable, Subject, of } from 'rxjs';
import { LanguageCode } from './app/models/language';
import { Place } from './app/models/place';
import { WikiEdit } from './app/models/wiki-edit';
import { EditFeedService } from './app/services/edit-feed-service';
import { PlaybackService } from './app/services/playback-service';
import { RecentChange, toHumanArticleEdit } from './app/services/recent-change';
import { RecentEditsService } from './app/services/recent-edits-service';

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

/** Stands in for the edits loaded when the page opens. Empty until a test fills it. */
export function fakeRecentEdits(loadRecent: () => Observable<Date | null> = () => of(null)) {
  const edits = signal<readonly WikiEdit[]>([]);
  const places = signal<readonly Place[]>([]);
  const articleKeys = signal<ReadonlySet<string>>(new Set());
  /** How often a test's code asked for the 20 minutes before. */
  const earlierLoads = signal(0);
  const loadEarlier = () => earlierLoads.update((count) => count + 1);
  const forget = (ids: ReadonlySet<string>) =>
    edits.update((all) => all.filter(({ id }) => !ids.has(id)));
  const provider = {
    provide: RecentEditsService,
    useValue: { edits, places, articleKeys, loadRecent, loadEarlier, forget },
  };
  return { edits, places, articleKeys, earlierLoads, provider };
}

/** Stands in for the reveal of the loaded edits. Live from the start, unless a test says otherwise. */
export function fakePlayback() {
  const playhead = signal<Date | null>(null);
  const isLive = computed(() => playhead() === null);
  return { playhead, provider: { provide: PlaybackService, useValue: { playhead, isLive } } };
}

/** Stands in for the live feed, for tests that are not about the connection. */
export function fakeFeed() {
  const edits$ = new Subject<WikiEdit>();
  let sent = 0;
  const send = (change: RecentChange) => {
    const edit = toHumanArticleEdit(change);
    if (edit) edits$.next(edit);
  };
  const sendEdit = (title: string, language: LanguageCode = 'en', user = 'Example username') =>
    send(recentChange({ title, user, wiki: `${language}wiki`, revision: { new: ++sent } }));
  return { send, sendEdit, provider: { provide: EditFeedService, useValue: { edits$ } } };
}

/** Stands in for the browser's EventSource. */
export class FakeEventSource {
  static readonly CLOSED = 2;
  static last: FakeEventSource;
  static opened = 0;

  onopen?: () => void;
  onerror?: () => void;
  onmessage?: (event: { data: string }) => void;
  readyState = 1;
  closed = false;
  private sent = 0;

  constructor(readonly url: string | URL) {
    FakeEventSource.last = this;
    FakeEventSource.opened++;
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
