import { signal } from '@angular/core';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { FakeEventSource, fakePlayback, fakeRecentEdits, recentChange } from '../testing';
import { App } from './app';
import { DescribedTrail } from './models/described-trail';
import { DescribedTrailsService } from './services/described-trails-service';
import { HighlightService } from './services/highlight-service';

describe('App', () => {
  let playback: ReturnType<typeof fakePlayback>;
  let recent: ReturnType<typeof fakeRecentEdits>;

  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
    playback = fakePlayback();
    recent = fakeRecentEdits();
    // The map needs WebGL, which the test environment does not have.
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [recent.provider, playback.provider],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the count and the trails in words', async () => {
    const trails = signal<readonly DescribedTrail[]>([]);
    TestBed.overrideProvider(DescribedTrailsService, { useValue: { trails } });
    const fixture = TestBed.createComponent(App);
    const page = fixture.nativeElement as HTMLElement;
    FakeEventSource.last.sendEdit('Tbilisi');
    trails.set([
      {
        editor: 'A',
        color: '#ff0000',
        text: { subject: 'Churches in Georgia', detail: '', sentence: '' },
        rank: 0,
        startedAt: new Date(),
      },
    ]);
    await fixture.whenStable();

    expect(page.querySelector('header')?.textContent).toContain('Edits received: 1');
    expect(page.querySelector('app-trail-list li')?.textContent).toContain('Churches in Georgia');
  });

  it('describes the lit trail on the map, and gives trails a turn once it is live', async () => {
    const described = ['A', 'B'].map((editor) => ({
      editor,
      color: '#ff0000',
      text: { subject: '', detail: '', sentence: `Someone is editing ${editor}.` },
      rank: 0,
      startedAt: new Date(),
    }));
    const lit = signal<{ editor: string } | undefined>(undefined);
    TestBed.overrideProvider(DescribedTrailsService, { useValue: { trails: signal(described) } });
    TestBed.overrideProvider(HighlightService, {
      useValue: { trail: lit, selected: signal(undefined), hovered: signal(undefined) },
    });
    playback.playhead.set(new Date());
    const fixture = TestBed.createComponent(App);
    const caption = async () => {
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).querySelector('.caption')?.textContent;
    };
    expect(await caption()).toBeUndefined();
    lit.set({ editor: 'B' });
    expect(await caption()).toBe('Someone is editing B.');

    expect(fixture.componentInstance['turns']()).toEqual([]);
    playback.playhead.set(null);
    expect(fixture.componentInstance['turns']()).toEqual(['A', 'B']);
  });

  it('says whether the map shows the last 20 minutes, is live or is reconnecting', async () => {
    playback.playhead.set(new Date(2026, 11, 23, 9, 5));
    const fixture = TestBed.createComponent(App);
    const label = async () => {
      await fixture.whenStable();
      const page = fixture.nativeElement as HTMLElement;
      return page.querySelector('.moment')?.textContent?.replace(/\s+/g, ' ').trim();
    };
    expect(await label()).toBe('Last 20 minutes');

    FakeEventSource.last.send(recentChange({ timestamp: 1 }));
    expect(await label()).toBe('Last 20 minutes · 09:05');

    playback.playhead.set(null);
    expect(await label()).toBe('Reconnecting…');
    FakeEventSource.last.onopen?.();
    expect(await label()).toBe('Live');
    FakeEventSource.last.onerror?.();
    expect(await label()).toBe('Reconnecting…');
  });

  it('says when it is a quiet hour', async () => {
    recent.edits.set([
      {
        id: 'en:1',
        editor: 'A',
        language: 'en',
        title: 'Tbilisi',
        url: '',
        time: new Date(),
      },
    ]);
    const fixture = TestBed.createComponent(App);
    FakeEventSource.last.onopen?.();
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.moment')?.textContent).toContain('Quiet hour · last 40 minutes');
  });
});
