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
const MAX_REQUESTS_PER_MINUTE = 60;
const MINUTE_MS = 60_000;
/** Wikipedia asks for no more than three requests at once. */
const MAX_AT_ONCE = 3;
const TIME_LIMIT_MS = 10_000;
const MAX_RETRIES = 2;
/** The successor of query.wikidata.org, which closes in June 2027. */
const QUERY_URL = 'https://query-next.wikidata.org/sparql';

type Service = 'api' | 'query';

interface Request {
  readonly url: string;
  readonly params: Record<string, string>;
  readonly headers?: Record<string, string>;
}

/** Sends every request to Wikipedia and Wikidata, so that they all share one limit. */
@Injectable({ providedIn: 'root' })
export class WikipediaClient {
  private readonly http = inject(HttpClient);
  private readonly queue = new Subject<Observable<unknown>>();
  /**
   * When each request of the last minute was sent, oldest first.
   * Measured with `performance.now()`, because the system clock can jump.
   */
  private readonly sentAt: number[] = [];
  /** The query service has limits of its own, so it does not hold up the rest, or the other way round. */
  private readonly pausedUntil = { api: 0, query: 0 };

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
    return this.enqueue<T>({
      url: `https://${host}/w/api.php`,
      params: { ...params, format: 'json', formatversion: '2', origin: '*' },
    });
  }

  /** Asks Wikidata a question in SPARQL, its query language. */
  queryWikidata<T extends object>(query: string): Observable<T> {
    const headers = { Accept: 'application/sparql-results+json' };
    return this.enqueue<T>({ url: QUERY_URL, params: { query }, headers });
  }

  private enqueue<T extends ApiResponse>(request: Request): Observable<T> {
    return new Observable<T>((subscriber) => {
      const cancelled = new ReplaySubject<void>(1);
      this.queue.next(
        this.send<T>(request).pipe(
          tap(subscriber),
          // The caller has the error. The queue has to carry on.
          catchError(() => EMPTY),
          takeUntil(cancelled),
        ),
      );
      return () => cancelled.next();
    });
  }

  private send<T extends ApiResponse>({ url, params, headers }: Request): Observable<T> {
    const service = url === QUERY_URL ? 'query' : 'api';

    return this.waitForTurn(service).pipe(
      switchMap(() =>
        // Replies can contain usernames, so the browser must not keep a copy.
        this.http.get<T>(url, { params, headers, cache: 'no-store' }).pipe(timeout(TIME_LIMIT_MS)),
      ),
      map((response) => {
        if (response.error) throw new WikipediaApiError(response.error.code);
        return response;
      }),
      retry({ count: MAX_RETRIES, delay: (error: unknown) => this.pauseIfAsked(service, error) }),
    );
  }

  private waitForTurn(service: Service): Observable<unknown> {
    return defer(() => {
      const wait = this.timeUntilTurn(service);
      if (wait > 0) return timer(wait).pipe(switchMap(() => this.waitForTurn(service)));

      this.sentAt.push(performance.now());
      return of(null);
    });
  }

  private timeUntilTurn(service: Service): number {
    const now = performance.now();
    while (this.sentAt.length > 0 && this.sentAt[0] <= now - MINUTE_MS) this.sentAt.shift();

    const untilSlot =
      this.sentAt.length < MAX_REQUESTS_PER_MINUTE ? 0 : this.sentAt[0] + MINUTE_MS - now;
    return Math.max(untilSlot, this.pausedUntil[service] - now);
  }

  /** Makes every request to the same service wait if it said to slow down. Passes on any other error. */
  private pauseIfAsked(service: Service, error: unknown): Observable<unknown> {
    const wait = rateLimitWait(error);
    if (wait === null) return throwError(() => error);

    console.warn(`Wikipedia asked us to slow down. Pausing for ${Math.ceil(wait / 1000)} seconds.`);
    this.pausedUntil[service] = Math.max(this.pausedUntil[service], performance.now() + wait);
    return of(null);
  }
}
