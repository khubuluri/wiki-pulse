import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { WikipediaClient } from './wikipedia-client';

describe('WikipediaClient', () => {
  let client: WikipediaClient;
  let http: HttpTestingController;
  let results: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
    client = TestBed.inject(WikipediaClient);
    http = TestBed.inject(HttpTestingController);
    results = [];
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const get = (name: string, priority?: 'visitor') =>
    client.get('en.wikipedia.org', { titles: name }, priority).subscribe({
      next: () => results.push(`${name} arrived`),
      error: () => results.push(`${name} failed`),
    });
  const sentAfter = (ms: number) => {
    vi.advanceTimersByTime(ms);
    return http.match(() => true);
  };
  const names = (requests: ReturnType<typeof sentAfter>) =>
    requests.map(({ request }) => request.params.get('titles'));
  /** Answers requests as soon as they are sent, and returns how many there were. */
  const answerAll = () => {
    let count = 0;
    for (let sent = sentAfter(0); sent.length > 0; sent = sentAfter(0)) {
      sent.forEach((request) => request.flush({}));
      count += sent.length;
    }
    return count;
  };
  const slowDown = (seconds: string) =>
    [
      'Too many requests',
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': seconds } },
    ] as const;

  it('sends right away, three at once, and the next as soon as one finishes', () => {
    ['A', 'B', 'C', 'D'].forEach((name) => get(name));

    const first = sentAfter(0);
    expect(names(first)).toEqual(['A', 'B', 'C']);
    first[1].flush({});
    expect(results).toEqual(['B arrived']);

    const [last] = sentAfter(0);
    expect(names([last])).toEqual(['D']);
    [first[0], first[2], last].forEach((request) => request.flush({}));
  });

  it('tells the browser not to keep a copy, because replies can contain usernames', () => {
    get('A');
    const [request] = sentAfter(0);
    expect(request.request.cache).toBe('no-store');
    request.flush({});
  });

  it('sends at most 60 requests in any minute', () => {
    for (let i = 0; i < 20; i++) get('early', 'visitor');
    expect(answerAll()).toBe(20);

    vi.advanceTimersByTime(30_000);
    for (let i = 0; i < 50; i++) get('late', 'visitor');
    expect(answerAll()).toBe(40);

    // The first 20 are a minute old now, which leaves room for the last 10.
    vi.advanceTimersByTime(29_999);
    expect(answerAll()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(answerAll()).toBe(10);
  });

  it('keeps 15 of them for the visitor', () => {
    for (let i = 0; i < 50; i++) get('background');
    expect(answerAll()).toBe(45);
    for (let i = 0; i < 20; i++) get('card', 'visitor');
    expect(answerAll()).toBe(15);

    vi.advanceTimersByTime(60_000);
    expect(answerAll()).toBe(10);
  });

  it('lets the visitor pass waiting background requests, but never sends more than three', () => {
    ['A', 'B', 'C', 'D', 'E', 'F', 'G'].forEach((name) => get(name));
    const running = sentAfter(0);
    get('card', 'visitor');
    expect(sentAfter(0)).toEqual([]);

    running[0].flush({});
    const second = sentAfter(0);
    running[1].flush({});
    const third = sentAfter(0);
    expect([second, third].map((sent) => sent.length)).toEqual([1, 1]);
    expect([...names(second), ...names(third)]).toContain('card');
    [running[2], ...second, ...third].forEach((request) => request.flush({}));
    expect(answerAll()).toBe(3);
  });

  it('pauses every request for as long as Wikipedia asks, then tries again', () => {
    get('A');
    sentAfter(0)[0].flush(...slowDown('45'));
    get('B');

    expect(sentAfter(44_999)).toEqual([]);
    const retried = sentAfter(1);
    expect(names(retried)).toEqual(['A', 'B']);
    retried.forEach((request) => request.flush({}));
    expect(results).toEqual(['A arrived', 'B arrived']);
  });

  it('asks Wikidata questions within the same limit', () => {
    for (let i = 0; i < 44; i++) get('page');
    expect(answerAll()).toBe(44);
    ['SELECT 1', 'SELECT 2'].forEach((query) => client.queryWikidata(query).subscribe());

    const [first, ...others] = sentAfter(0);
    expect(others).toEqual([]);
    expect(first.request.url).toBe('https://query-next.wikidata.org/sparql');
    expect(first.request.params.get('query')).toBe('SELECT 1');
    expect(first.request.headers.get('Accept')).toBe('application/sparql-results+json');
    first.flush({});
    expect(answerAll()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(answerAll()).toBe(1);
  });

  it('carries on with Wikipedia while only the query service asks for a pause', () => {
    client.queryWikidata('SELECT 1').subscribe(() => results.push('answer arrived'));
    sentAfter(0)[0].flush(...slowDown('45'));
    get('A');
    sentAfter(0)[0].flush({});
    expect(results).toEqual(['A arrived']);

    expect(sentAfter(44_999)).toEqual([]);
    sentAfter(1)[0].flush({});
    expect(results).toEqual(['A arrived', 'answer arrived']);
  });

  it('gives up after being told to slow down three times', () => {
    get('A');
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(results).toEqual([]);
      sentAfter(5_000)[0].flush(...slowDown('5'));
    }

    expect(results).toEqual(['A failed']);
    expect(sentAfter(60_000)).toEqual([]);
  });

  it('gives up on a request after ten seconds, without holding up the others', () => {
    ['stuck', 'B', 'C', 'D'].forEach((name) => get(name));
    const [stuck, ...others] = sentAfter(9_999);
    others.forEach((request) => request.flush({}));
    sentAfter(0)[0].flush({});
    expect(stuck.cancelled).toBe(false);

    vi.advanceTimersByTime(1);
    expect(stuck.cancelled).toBe(true);
    expect(results).toEqual(['B arrived', 'C arrived', 'D arrived', 'stuck failed']);
  });

  it('treats an error inside a successful response as a failure, and carries on', () => {
    get('A');
    sentAfter(0)[0].flush({ error: { code: 'badvalue' } });
    get('B');
    sentAfter(0)[0].flush({});

    expect(results).toEqual(['A failed', 'B arrived']);
  });

  it('does not send a request that was cancelled while it waited', () => {
    ['A', 'B', 'C'].forEach((name) => get(name));
    const waiting = get('D');
    waiting.unsubscribe();

    sentAfter(0).forEach((request) => request.flush({}));
    expect(sentAfter(0)).toEqual([]);
  });
});
