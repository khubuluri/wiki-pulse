import { TestBed } from '@angular/core/testing';
import { FakeEventSource, recentChange } from '../../testing';
import { EditFeedService } from './edit-feed-service';

describe('EditFeedService', () => {
  let feed: EditFeedService;
  let source: FakeEventSource;

  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
    feed = TestBed.inject(EditFeedService);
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

  it('counts and lists only the edits it keeps, newest first', () => {
    source.sendEdit('First');
    source.send(recentChange({ bot: true }));
    source.sendEdit('Second');

    expect(feed.count()).toBe(2);
    expect(feed.latest().map(({ title }) => title)).toEqual(['Second', 'First']);
  });

  it('lists the latest 50 edits but keeps counting', () => {
    for (let i = 1; i <= 60; i++) source.sendEdit(`Article ${i}`);

    expect(feed.count()).toBe(60);
    expect(feed.latest()).toHaveLength(50);
    expect(feed.latest()[0].title).toBe('Article 60');
  });

  it('closes the connection when destroyed', () => {
    TestBed.resetTestingModule();
    expect(source.closed).toBe(true);
  });
});
