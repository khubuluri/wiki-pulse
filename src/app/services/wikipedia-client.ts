import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Observable,
  ReplaySubject,
  Subject,
  catchError,
  defer,
  map,
  mergeMap,
  of,
  retry,
  switchMap,
  takeUntil,
  tap,
  throwError,
  timeout,
  timer,
} from 'rxjs';
import { ApiResponse, WikipediaApiError, rateLimitWait } from './wikipedia-api';

/** Our own limit. Wikipedia allows a browser 200 requests a minute, but that may change. */
const MAX_REQUESTS_PER_MINUTE = 48;
const MINUTE_MS = 60_000;
/** Wikipedia asks for no more than three requests at once. */
const MAX_AT_ONCE = 3;
const TIME_LIMIT_MS = 10_000;
const MAX_RETRIES = 2;

/** Sends every request to Wikipedia's API, so that they all share one limit. */
@Injectable({ providedIn: 'root' })
export class WikipediaClient {
  private readonly http = inject(HttpClient);
  private readonly queue = new Subject<Observable<unknown>>();
  /**
   * When each request of the last minute was sent, oldest first.
   * Measured with `performance.now()`, because the system clock can jump.
   */
  private readonly sentAt: number[] = [];
  private pausedUntil = 0;

  constructor() {
    this.queue
      .pipe(
        mergeMap((request) => request, MAX_AT_ONCE),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  /** Sends the request as soon as the limits allow. Unsubscribing cancels it, even while it waits. */
  get<T extends ApiResponse>(host: string, params: Record<string, string>): Observable<T> {
    return new Observable<T>((subscriber) => {
      const cancelled = new ReplaySubject<void>(1);
      this.queue.next(
        this.send<T>(host, params).pipe(
          tap(subscriber),
          // The caller has the error. The queue has to carry on.
          catchError(() => EMPTY),
          takeUntil(cancelled),
        ),
      );
      return () => cancelled.next();
    });
  }

  private send<T extends ApiResponse>(host: string, params: Record<string, string>): Observable<T> {
    const url = `https://${host}/w/api.php`;
    const allParams = { ...params, format: 'json', formatversion: '2', origin: '*' };

    return this.waitForTurn().pipe(
      switchMap(() =>
        // Replies can contain usernames, so the browser must not keep a copy.
        this.http
          .get<T>(url, { params: allParams, cache: 'no-store' })
          .pipe(timeout(TIME_LIMIT_MS)),
      ),
      map((response) => {
        if (response.error) throw new WikipediaApiError(response.error.code);
        return response;
      }),
      retry({ count: MAX_RETRIES, delay: (error: unknown) => this.pauseIfAsked(error) }),
    );
  }

  private waitForTurn(): Observable<unknown> {
    return defer(() => {
      const wait = this.timeUntilTurn();
      if (wait > 0) return timer(wait).pipe(switchMap(() => this.waitForTurn()));

      this.sentAt.push(performance.now());
      return of(null);
    });
  }

  private timeUntilTurn(): number {
    const now = performance.now();
    while (this.sentAt.length > 0 && this.sentAt[0] <= now - MINUTE_MS) this.sentAt.shift();

    const untilSlot =
      this.sentAt.length < MAX_REQUESTS_PER_MINUTE ? 0 : this.sentAt[0] + MINUTE_MS - now;
    return Math.max(untilSlot, this.pausedUntil - now);
  }

  /** Makes every request wait if Wikipedia said to slow down. Passes on any other error. */
  private pauseIfAsked(error: unknown): Observable<unknown> {
    const wait = rateLimitWait(error);
    if (wait === null) return throwError(() => error);

    console.warn(`Wikipedia asked us to slow down. Pausing for ${Math.ceil(wait / 1000)} seconds.`);
    this.pausedUntil = Math.max(this.pausedUntil, performance.now() + wait);
    return of(null);
  }
}
