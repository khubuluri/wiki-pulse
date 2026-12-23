import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { FakeEventSource, fakePlayback, fakeRecentEdits, recentChange } from '../testing';
import { App } from './app';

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

  it('shows the count and the latest edits', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    FakeEventSource.last.sendEdit('Tbilisi');
    await fixture.whenStable();

    expect(page.querySelector('header')?.textContent).toContain('Edits received: 1');
    const link = page.querySelector<HTMLAnchorElement>('app-edit-list a');
    expect(link?.textContent).toBe('Tbilisi');
    expect(page.querySelector('app-edit-list')?.textContent).toContain('English');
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
