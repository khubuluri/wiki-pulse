import { TestBed } from '@angular/core/testing';
import { WikiEdit } from '../models/wiki-edit';
import { FakeEventSource, fakeRecentEdits, recentChange } from '../../testing';
import { EditsService } from './edits-service';

const START = Date.parse('2026-12-23T10:00:00Z');

describe('EditsService', () => {
  let service: EditsService;
  let source: FakeEventSource;
  let recent: ReturnType<typeof fakeRecentEdits>;

  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
    recent = fakeRecentEdits();
    TestBed.configureTestingModule({ providers: [recent.provider] });
    service = TestBed.inject(EditsService);
    source = FakeEventSource.last;
  });

  afterEach(() => vi.unstubAllGlobals());

  /** Each edit is saved as many seconds after the start as its revision number. */
  const loaded = (revision: number): WikiEdit => ({
    id: `en:${revision}`,
    editor: 'editor-1',
    language: 'en',
    title: `Article ${revision}`,
    url: '',
    time: new Date(START + revision * 1000),
  });
  const sendLive = (revision: number) =>
    source.send(
      recentChange({
        title: `Article ${revision}`,
        revision: { new: revision },
        timestamp: START / 1000 + revision,
      }),
    );

  it('counts an edit once when it was both loaded and received live', () => {
    recent.edits.set([loaded(1), loaded(2)]);
    sendLive(2);
    sendLive(3);

    expect(service.all().map(({ id }) => id)).toEqual(['en:1', 'en:2', 'en:3']);
  });

  it('forgets loaded and live edits, but still counts them', () => {
    recent.edits.set([loaded(1), loaded(2)]);
    [2, 3, 4].forEach(sendLive);
    expect(service.receivedCount()).toBe(4);

    service.forget(new Set(['en:1', 'en:2', 'en:3']));
    expect(service.all().map(({ id }) => id)).toEqual(['en:4']);
    expect(service.receivedCount()).toBe(4);

    sendLive(5);
    expect(service.receivedCount()).toBe(5);
  });
});
