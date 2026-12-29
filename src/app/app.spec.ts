import { signal } from '@angular/core';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { FakeEventSource, fakePlayback, fakeRecentEdits, recentChange } from '../testing';
import { App } from './app';
import { DescribedTrail } from './models/described-trail';
import { Place } from './models/place';
import { Trail } from './models/trail';
import { DescribedTrailsService } from './services/described-trails-service';
import { EditFeedService } from './services/edit-feed-service';
import { HighlightService } from './services/highlight-service';
import { MotionService } from './services/motion-service';
import { TrailService } from './services/trail-service';

describe('App', () => {
  let playback: ReturnType<typeof fakePlayback>;
  let recent: ReturnType<typeof fakeRecentEdits>;

  beforeEach(() => {
    localStorage.clear();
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

  it('shows how much is edited, and the trails in words', async () => {
    const trails = signal<readonly DescribedTrail[]>([]);
    TestBed.overrideProvider(DescribedTrailsService, { useValue: { trails } });
    const fixture = TestBed.createComponent(App);
    const page = fixture.nativeElement as HTMLElement;
    const count = async () => {
      await fixture.whenStable();
      return page.querySelector('.count')?.textContent?.replace(/\s+/g, ' ').trim();
    };
    expect(await count()).toBe('');
    FakeEventSource.last.sendEdit('Tbilisi');
    FakeEventSource.last.sendEdit('Batumi');
    expect(await count()).toBe('2 Wikipedia edits in 11 languages in the last 20 minutes');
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
      useValue: {
        trail: lit,
        selected: signal(undefined),
        hovered: signal(undefined),
        opened: signal(undefined),
      },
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
    const isLit = () =>
      (fixture.nativeElement as HTMLElement).querySelector('.moment')?.classList.contains('live');
    expect(await label()).toBe('Loading…');

    FakeEventSource.last.send(recentChange({ timestamp: 1 }));
    expect(await label()).toBe('Last 20 minutes · 09:05');
    FakeEventSource.last.onopen?.();
    await label();
    expect(isLit()).toBe(false);
    FakeEventSource.last.onerror?.();

    playback.playhead.set(null);
    expect(await label()).toBe('Reconnecting…');
    expect(isLit()).toBe(false);
    FakeEventSource.last.onopen?.();
    expect(await label()).toBe('Live');
    expect(isLit()).toBe(true);
    FakeEventSource.last.onerror?.();
    expect(await label()).toBe('Reconnecting…');
    expect(isLit()).toBe(false);
  });

  describe('a chosen trail', () => {
    const place: Place = {
      id: 'Q994',
      language: 'en',
      title: 'Tbilisi',
      longitude: 44.8,
      latitude: 41.7,
    };
    const trail: Trail = { editor: 'A', stops: [{ place, time: new Date() }] };
    const described = { editor: 'A', color: '', text: { subject: '', detail: '', sentence: 'A.' } };
    let highlight: HighlightService;
    let page: HTMLElement;
    let update: () => Promise<unknown>;

    beforeEach(async () => {
      TestBed.overrideProvider(DescribedTrailsService, {
        useValue: { trails: signal([described]) },
      });
      TestBed.overrideProvider(TrailService, {
        useValue: {
          trails: signal([trail]),
          places: signal([place]),
          now: signal(new Date()),
          recentCount: signal(0),
          kept: signal(undefined),
          isQuiet: signal(false),
          lastEdit: () => undefined,
        },
      });
      const fixture = TestBed.createComponent(App);
      highlight = TestBed.inject(HighlightService);
      page = fixture.nativeElement as HTMLElement;
      update = () => fixture.whenStable();
      await update();
    });

    it('can be followed from its first place, whose note replaces the sentence', async () => {
      highlight.hovered.set('A');
      await update();
      expect(page.querySelector('.caption')).not.toBeNull();
      // Pointing at a trail is not choosing it.
      expect(page.querySelector('.follow')).toBeNull();

      highlight.selected.set('A');
      await update();
      const follow = page.querySelector<HTMLElement>('.about .follow')!;
      // The keyboard and screen readers have their own in the list.
      expect(follow.getAttribute('tabindex')).toBe('-1');
      expect(follow.getAttribute('aria-hidden')).toBe('true');
      follow.click();
      expect(highlight.isKeyboardInNote()).toBe(false);
      await update();
      expect(highlight.opened()).toMatchObject({ place, editor: 'A' });
      expect(page.querySelector('.caption')).toBeNull();
      // On small screens, the note covers the list, which must not be reached by accident.
      expect(page.querySelector('.panel')?.classList).toContain('behind-note');
      highlight.stepBack();
      await update();
      expect(page.querySelector('.panel')?.classList).not.toContain('behind-note');
    });

    it('closes with Escape, after its note', () => {
      const press = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key }));
      highlight.open(place, 'A');
      press('a');
      expect(highlight.opened()).toBeDefined();
      press('Escape');
      expect(highlight.opened()).toBeUndefined();
      expect(highlight.selected()).toBe('A');
      press('Escape');
      expect(highlight.selected()).toBeUndefined();
    });
  });

  it('has the trails before the map, for the keyboard', () => {
    const page = TestBed.createComponent(App).nativeElement as HTMLElement;
    const parts = [...page.querySelectorAll('main > section')].map(({ ariaLabel }) => ariaLabel);
    expect(parts).toEqual(['Trails', 'Map of edited articles']);
  });

  it('has a switch for motion, which says whether it is on', async () => {
    const fixture = TestBed.createComponent(App);
    const motion = TestBed.inject(MotionService);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      'button[role=switch]',
    )!;
    expect(button.textContent?.trim()).toBe('Motion');
    expect(button.getAttribute('aria-checked')).toBe('true');

    const fade = () => (fixture.nativeElement as HTMLElement).style.getPropertyValue('--fade');
    expect(fade()).toBe('700ms');

    button.click();
    await fixture.whenStable();
    expect(motion.on()).toBe(false);
    expect(fade()).toBe('0ms');
    expect(button.getAttribute('aria-checked')).toBe('false');
  });

  it('says why there are no trails', async () => {
    const places = signal<unknown[]>([]);
    const trails = signal<unknown[]>([]);
    TestBed.overrideProvider(DescribedTrailsService, { useValue: { trails: signal([]) } });
    TestBed.overrideProvider(TrailService, {
      useValue: {
        places,
        trails,
        now: signal(new Date()),
        recentCount: signal(0),
        kept: signal(undefined),
        isQuiet: signal(false),
      },
    });
    playback.playhead.set(new Date());
    const fixture = TestBed.createComponent(App);
    const text = () => fixture.componentInstance['emptyText']();
    TestBed.inject(EditFeedService).edits$.subscribe();
    const looking = 'Looking for the first trails…';
    expect(text()).toBe(looking);

    playback.playhead.set(null);
    expect(text()).toContain('There is no connection to Wikipedia right now.');
    FakeEventSource.last.onopen?.();
    expect(text()).toBe(`${looking} This can take a few minutes.`);

    // The edits are loaded, but Wikidata has not said yet which of them are at a place.
    recent.articleKeys.set(new Set(['en:Tbilisi']));
    expect(text()).toBe(looking);
    places.set([{}]);
    trails.set([{}]);
    expect(text()).toBe(looking);
    trails.set([]);
    expect(text()).toContain('Nobody is working through several places right now.');
  });

  it('says so when the code of the map cannot be loaded', async () => {
    const fixture = TestBed.createComponent(App);
    const [map] = await fixture.getDeferBlocks();
    await map.render(DeferBlockState.Error);
    const notice = (fixture.nativeElement as HTMLElement).querySelector('.notice');
    expect(notice?.textContent).toContain('The map could not be loaded.');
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
