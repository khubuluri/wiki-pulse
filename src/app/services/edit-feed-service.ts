import { Injectable, inject, signal } from '@angular/core';
import { Observable, defaultIfEmpty, filter, map, of, share, switchMap, timeout } from 'rxjs';
import { RecentChange, toHumanArticleEdit } from './recent-change';
import { RecentEditsService } from './recent-edits-service';

const FEED_URL = 'https://stream.wikimedia.org/v2/stream/recentchange';
/**
 * The feed starts this long before the loaded edits end, so that none are missed in between.
 * Edits that arrive twice are recognised by their ID.
 */
const OVERLAP_MS = 10_000;
/** If the recent edits take longer than this to load, follow the feed from now on instead. */
const MAX_WAIT_MS = 10_000;

/** Live human edits to Wikipedia articles in the languages we follow. */
@Injectable({ providedIn: 'root' })
export class EditFeedService {
  private readonly isConnected = signal(false);
  readonly connected = this.isConnected.asReadonly();

  readonly edits$ = inject(RecentEditsService).firstAnswerAt$.pipe(
    timeout({ first: MAX_WAIT_MS, with: () => of(null) }),
    defaultIfEmpty(null),
    switchMap((loadedUntil) => this.openFeed(loadedUntil)),
    map(toHumanArticleEdit),
    filter((edit) => edit !== null),
    share(),
  );

  private openFeed(loadedUntil: Date | null): Observable<RecentChange> {
    const url = new URL(FEED_URL);
    if (loadedUntil) {
      const since = new Date(loadedUntil.getTime() - OVERLAP_MS);
      url.searchParams.set('since', since.toISOString());
    }

    return new Observable((subscriber) => {
      const source = new EventSource(url);
      source.onopen = () => this.isConnected.set(true);
      // The browser reconnects by itself, and continues from the last edit it received.
      source.onerror = () => this.isConnected.set(false);
      source.onmessage = (event: MessageEvent<string>) =>
        subscriber.next(JSON.parse(event.data) as RecentChange);

      return () => {
        source.close();
        this.isConnected.set(false);
      };
    });
  }
}
