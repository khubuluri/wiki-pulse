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
  let loads: number;
  let hidden: boolean;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    FakeEventSource.opened = 0;
    hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    loads = 0;
    const recent = fakeRecentEdits(() => {
      loads++;
      return (firstAnswerAt$ = new Subject());
    });
    TestBed.configureTestingModule({ providers: [recent.provider] });
    feed = TestBed.inject(EditFeedService);
    titles = [];
    subscription = feed.edits$.subscribe(({ title }) => titles.push(title));
  });

  afterEach(() => {
    subscription.unsubscribe();
    vi.restoreAllMocks();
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

  it('loads the recent edits again if it never got a connection', () => {
    start();
    source.readyState = 0;
    source.onerror?.();
    expect(source.closed).toBe(true);
    vi.advanceTimersByTime(5_000);
    expect(loads).toBe(2);

    start(new Date('2026-12-23T12:00:00Z'));
    expect(since()).toBe('2026-12-23T11:59:50.000Z');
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

  describe('recovering', () => {
    const LOADED_AT = new Date('2026-12-23T12:00:00Z');
    const giveUp = () => {
      FakeEventSource.last.readyState = FakeEventSource.CLOSED;
      FakeEventSource.last.onerror?.();
    };
    const setHidden = (value: boolean) => {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };

    beforeEach(() => {
      start(LOADED_AT);
      source.onopen?.();
      source.sendEdit('Before');
    });

    it('leaves a short drop to the browser, which continues where it was', () => {
      source.readyState = 0;
      source.onerror?.();
      vi.advanceTimersByTime(20_000);
      source.sendEdit('After');

      expect(loads).toBe(1);
      expect(FakeEventSource.opened).toBe(1);
      expect(titles).toEqual(['Before', 'After']);
    });

    it('loads the recent edits and joins again when the browser gives up', () => {
      giveUp();
      expect(source.closed).toBe(true);
      vi.advanceTimersByTime(4_999);
      expect(loads).toBe(1);
      vi.advanceTimersByTime(1);
      expect(loads).toBe(2);

      start(new Date('2026-12-23T12:30:00Z'));
      expect(since()).toBe('2026-12-23T12:29:50.000Z');
      source.sendEdit('After');
      expect(titles).toEqual(['Before', 'After']);
    });

    it('does the same after 30 seconds of silence, but not while edits arrive', () => {
      vi.advanceTimersByTime(29_000);
      source.send(recentChange({ bot: true }));
      vi.advanceTimersByTime(29_999);
      expect(source.closed).toBe(false);

      vi.advanceTimersByTime(1);
      expect(source.closed).toBe(true);
      expect(feed.connected()).toBe(false);
      vi.advanceTimersByTime(5_000);
      expect(loads).toBe(2);
    });

    it('waits longer after each failure, and never carries on with a gap', () => {
      giveUp();
      for (const [i, seconds] of [5, 10, 20, 40, 60, 60].entries()) {
        vi.advanceTimersByTime(seconds * 1000 - 1);
        expect(loads).toBe(i + 1);
        vi.advanceTimersByTime(1);
        expect(loads).toBe(i + 2);
        firstAnswerAt$.complete();
      }
      expect(FakeEventSource.opened).toBe(1);

      vi.advanceTimersByTime(60_000);
      start(LOADED_AT);
      source.sendEdit('After');
      giveUp();
      vi.advanceTimersByTime(5_000);
      expect(loads).toBe(9);
    });

    it('waits while offline, and tries as soon as the connection is back', () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      giveUp();
      vi.advanceTimersByTime(50_000);
      expect(loads).toBe(1);

      window.dispatchEvent(new Event('online'));
      expect(loads).toBe(2);
    });

    it('pauses when the tab has been hidden for a minute, and catches up on return', () => {
      setHidden(true);
      vi.advanceTimersByTime(20_000);
      source.sendEdit('Hidden');
      vi.advanceTimersByTime(20_000);
      source.sendEdit('Still hidden');
      vi.advanceTimersByTime(19_999);
      expect(source.closed).toBe(false);
      vi.advanceTimersByTime(1);
      expect(source.closed).toBe(true);

      vi.advanceTimersByTime(3_600_000);
      expect(loads).toBe(1);
      setHidden(false);
      expect(loads).toBe(2);
      start(new Date('2026-12-23T13:01:00Z'));
      expect(since()).toBe('2026-12-23T13:00:50.000Z');
    });

    it('is not interrupted by a short visit to another tab', () => {
      setHidden(true);
      vi.advanceTimersByTime(20_000);
      setHidden(false);
      source.sendEdit('After');
      vi.advanceTimersByTime(20_000);
      source.sendEdit('Later');
      vi.advanceTimersByTime(25_000);

      expect(source.closed).toBe(false);
      expect(loads).toBe(1);
    });
  });
});
