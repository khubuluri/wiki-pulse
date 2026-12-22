import { Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, filter, map, scan, share } from 'rxjs';
import { WikiEdit } from '../models/wiki-edit';
import { RecentChange, toHumanArticleEdit } from './recent-change';

const FEED_URL = 'https://stream.wikimedia.org/v2/stream/recentchange';
const LATEST_EDITS = 50;

/** Live human edits to Wikipedia articles in the languages we follow. */
@Injectable({ providedIn: 'root' })
export class EditFeedService {
  private readonly isConnected = signal(false);
  readonly connected = this.isConnected.asReadonly();

  readonly edits$ = this.openFeed().pipe(
    map(toHumanArticleEdit),
    filter((edit) => edit !== null),
    share(),
  );

  readonly count = toSignal(this.edits$.pipe(scan((count) => count + 1, 0)), { initialValue: 0 });

  readonly latest = toSignal(
    this.edits$.pipe(
      scan((latest: readonly WikiEdit[], edit) => [edit, ...latest].slice(0, LATEST_EDITS), []),
    ),
    { initialValue: [] },
  );

  private openFeed(): Observable<RecentChange> {
    return new Observable((subscriber) => {
      const source = new EventSource(FEED_URL);
      source.onopen = () => this.isConnected.set(true);
      // The browser reconnects by itself after a dropped connection, so the stream stays open here.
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
