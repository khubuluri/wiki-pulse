import { TestBed } from '@angular/core/testing';
import { Subject, Subscription } from 'rxjs';
import { FakeEventSource, fakeRecentEdits, recentChange } from '../../testing';
import { EditFeedService } from './edit-feed-service';

describe('EditFeedService', () => {
  let feed: EditFeedService;
  let source: FakeEventSource;
  let titles: string[];
  let subscription: Subscription;
  let firstAnswerAt$: Subject<Date | null>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    FakeEventSource.opened = 0;
    firstAnswerAt$ = new Subject();
    TestBed.configureTestingModule({ providers: [fakeRecentEdits(firstAnswerAt$).provider] });
    feed = TestBed.inject(EditFeedService);
    titles = [];
    subscription = feed.edits$.subscribe(({ title }) => titles.push(title));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const start = (loadedUntil: Date | null = null) => {
    firstAnswerAt$.next(loadedUntil);
    source = FakeEventSource.last;
  };
  const since = () => new URL(FakeEventSource.last.url).searchParams.get('since');

  it('starts ten seconds before the loaded edits end, by the clock of Wikipedia', () => {
    vi.setSystemTime(new Date('2031-01-01T00:00:00Z'));
    expect(FakeEventSource.opened).toBe(0);

    start(new Date('2026-12-23T12:00:00Z'));
    expect(FakeEventSource.opened).toBe(1);
    expect(since()).toBe('2026-12-23T11:59:50.000Z');
  });

  it('follows the feed from now on if nothing has loaded after ten seconds', () => {
    vi.advanceTimersByTime(9_999);
    expect(FakeEventSource.opened).toBe(0);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.opened).toBe(1);
    expect(since()).toBeNull();

    firstAnswerAt$.next(new Date('2026-12-23T12:00:00Z'));
    expect(FakeEventSource.opened).toBe(1);
  });

  it('follows the feed from now on as soon as loading has failed', () => {
    firstAnswerAt$.complete();
    expect(FakeEventSource.opened).toBe(1);
    expect(since()).toBeNull();
  });

  it('follows the connection as it opens, drops and comes back', () => {
    start();
    expect(feed.connected()).toBe(false);
    source.onopen?.();
    expect(feed.connected()).toBe(true);
    source.onerror?.();
    expect(feed.connected()).toBe(false);
    expect(source.closed).toBe(false);
    source.onopen?.();
    expect(feed.connected()).toBe(true);
  });

  it('passes on only the edits it keeps', () => {
    start();
    source.sendEdit('First');
    source.send(recentChange({ bot: true }));
    source.sendEdit('Second');

    expect(titles).toEqual(['First', 'Second']);
  });

  it('closes the connection when nobody listens any more', () => {
    start();
    subscription.unsubscribe();
    expect(source.closed).toBe(true);
  });
});
