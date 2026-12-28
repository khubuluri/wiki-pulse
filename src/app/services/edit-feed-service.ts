import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import {
  EMPTY,
  Observable,
  defaultIfEmpty,
  defer,
  distinctUntilChanged,
  filter,
  fromEvent,
  map,
  merge,
  of,
  retry,
  share,
  startWith,
  switchMap,
  take,
  tap,
  timeout,
  timer,
} from 'rxjs';
import { RecentChange, toHumanArticleEdit } from './recent-change';
import { RecentEditsService } from './recent-edits-service';

const FEED_URL = 'https://stream.wikimedia.org/v2/stream/recentchange';
/**
 * The feed starts this long before the loaded edits end, so that none are missed in between.
 * Edits that arrive twice are recognised by their ID.
 */
const OVERLAP_MS = 10_000;
/** If the recent edits take longer than this to load, carry on without them. */
const MAX_WAIT_MS = 10_000;
/** Wikipedia is edited many times a second, so a feed this silent is broken. */
const MAX_SILENCE_MS = 30_000;
/** The wait before trying again. It doubles after each failure, up to a minute. */
const RETRY_MS = 5_000;
const MAX_RETRY_MS = 60_000;
/** How long a tab is hidden before the feed pauses. It uses about 4 MB a minute. */
const HIDDEN_MS = 60_000;

/** Live human edits to Wikipedia articles in the languages we follow. */
@Injectable({ providedIn: 'root' })
export class EditFeedService {
  private readonly recentEdits = inject(RecentEditsService);
  private readonly document = inject(DOCUMENT);

  private readonly isConnected = signal(false);
  readonly connected = this.isConnected.asReadonly();
  private hasFollowed = false;

  readonly edits$ = this.isWatched().pipe(
    switchMap((isWatched) => (isWatched ? this.follow() : EMPTY)),
    map(toHumanArticleEdit),
    filter((edit) => edit !== null),
    share(),
  );

  /** Whether somebody may be looking. A short visit to another tab does not count as leaving. */
  private isWatched(): Observable<boolean> {
    return fromEvent(this.document, 'visibilitychange').pipe(
      startWith(null),
      switchMap(() => (this.document.hidden ? timer(HIDDEN_MS).pipe(map(() => false)) : of(true))),
      startWith(true),
      distinctUntilChanged(),
    );
  }

  /** Loads the recent edits and joins the feed where they end, again after every failure. */
  private follow(): Observable<RecentChange> {
    return defer(() => this.recentEdits.loadRecent()).pipe(
      timeout({ first: MAX_WAIT_MS, with: () => of(null) }),
      defaultIfEmpty(null),
      switchMap((loadedUntil) => {
        // On opening, a feed without recent edits is better than nothing. Later, it leaves a gap.
        if (!loadedUntil && this.hasFollowed) throw new Error('Could not load the missed edits');
        return this.openFeed(loadedUntil);
      }),
      tap(() => (this.hasFollowed = true)),
      retry({ delay: (_, failures) => this.waitToRetry(failures), resetOnSuccess: true }),
    );
  }

  private waitToRetry(failures: number): Observable<unknown> {
    const isOnline = this.document.defaultView?.navigator.onLine ?? true;
    // Without a connection, trying often only uses up our own request limit.
    const wait = isOnline ? RETRY_MS * 2 ** (failures - 1) : MAX_RETRY_MS;
    return merge(
      fromEvent(this.document.defaultView ?? window, 'online'),
      timer(Math.min(wait, MAX_RETRY_MS)),
    ).pipe(take(1));
  }

  private openFeed(loadedUntil: Date | null): Observable<RecentChange> {
    const url = new URL(FEED_URL);
    if (loadedUntil) {
      const since = new Date(loadedUntil.getTime() - OVERLAP_MS);
      url.searchParams.set('since', since.toISOString());
    }

    return new Observable<RecentChange>((subscriber) => {
      const source = new EventSource(url);
      let hasOpened = false;
      source.onopen = () => {
        hasOpened = true;
        this.isConnected.set(true);
      };
      source.onerror = () => {
        this.isConnected.set(false);
        // After a short drop, the browser reconnects and continues from the last edit it received.
        // After a server error, it gives up. Without a first connection there is nothing to continue
        // from, so we start over, and load the recent edits as well.
        if (!hasOpened || source.readyState === EventSource.CLOSED) {
          subscriber.error(new Error('Feed closed'));
        }
      };
      source.onmessage = (event: MessageEvent<string>) =>
        subscriber.next(JSON.parse(event.data) as RecentChange);

      return () => {
        source.close();
        this.isConnected.set(false);
      };
    }).pipe(timeout({ each: MAX_SILENCE_MS }));
  }
}
