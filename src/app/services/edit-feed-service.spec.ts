import { TestBed } from '@angular/core/testing';
import { Subscription } from 'rxjs';
import { FakeEventSource, recentChange } from '../../testing';
import { EditFeedService } from './edit-feed-service';

describe('EditFeedService', () => {
  let feed: EditFeedService;
  let source: FakeEventSource;
  let titles: string[];
  let subscription: Subscription;

  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
    feed = TestBed.inject(EditFeedService);
    titles = [];
    subscription = feed.edits$.subscribe(({ title }) => titles.push(title));
    source = FakeEventSource.last;
  });

  afterEach(() => vi.unstubAllGlobals());

  it('follows the connection as it opens, drops and comes back', () => {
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
    source.sendEdit('First');
    source.send(recentChange({ bot: true }));
    source.sendEdit('Second');

    expect(titles).toEqual(['First', 'Second']);
  });

  it('closes the connection when nobody listens any more', () => {
    subscription.unsubscribe();
    expect(source.closed).toBe(true);
  });
});
