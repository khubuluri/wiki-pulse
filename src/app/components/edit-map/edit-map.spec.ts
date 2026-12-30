import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StylePropertySpecification, createExpression } from '@maplibre/maplibre-gl-style-spec';
import { Map as MapLibreMap } from 'maplibre-gl';
import { of } from 'rxjs';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { HighlightService } from '../../services/highlight-service';
import { MotionService } from '../../services/motion-service';
import { PlaceDetailsService } from '../../services/place-details-service';
import { trailColor } from '../../services/trail-colors';
import { TrailService } from '../../services/trail-service';
import { fakePlayback } from '../../../testing';
import { NoteLayout } from '../place-note/note-layout';
import { EditMap } from './edit-map';

// MapLibre needs WebGL, which the test environment does not have.
const mapLibre = vi.hoisted(() => {
  const sources = {
    dots: { setData: vi.fn() },
    'light-1': { setData: vi.fn() },
    'light-2': { setData: vi.fn() },
  };
  /** What the map was last told, by layer and property. */
  const paint: Record<string, unknown> = {};
  /** The lights of new places that are on the map. */
  const markers: { element: HTMLElement; at?: number[] }[] = [];
  const canvas = { style: { cursor: '' } };
  const container = { clientWidth: 1000, clientHeight: 1000 };
  const center = { lng: 0, lat: 0 };
  /** Far out, unless a test comes closer. */
  const view = { zoom: 2 };
  const map = {
    on: vi.fn(),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    getSource: vi.fn((id: keyof typeof sources) => sources[id]),
    setPaintProperty: vi.fn((layer: string, property: string, value: unknown) => {
      paint[`${layer} ${property}`] = value;
    }),
    queryRenderedFeatures: vi.fn((): unknown[] => []),
    getCanvas: () => canvas,
    getContainer: () => container,
    // One degree is ten pixels, with longitude 0 and latitude 0 in the top left corner.
    project: ([longitude, latitude]: number[]) => ({ x: longitude * 10, y: latitude * 10 }),
    fitBounds: vi.fn(),
    flyTo: vi.fn(),
    jumpTo: vi.fn(),
    getCenter: () => center,
    getZoom: () => view.zoom,
    panBy: vi.fn(),
    isMoving: vi.fn(() => false),
    dragPan: { enable: vi.fn() },
    getStyle: () => ({ layers: [] }),
    setStyle: vi.fn(),
    remove: vi.fn(),
  };
  return { sources, paint, markers, map, canvas, container, center, view };
});

vi.mock('maplibre-gl', () => ({
  Map: vi.fn(function () {
    return mapLibre.map;
  }),
  Marker: class {
    private readonly marker: { element: HTMLElement; at?: number[] };
    constructor({ element }: { element: HTMLElement }) {
      this.marker = { element };
    }
    setLngLat(at: number[]) {
      this.marker.at = at;
      return this;
    }
    addTo() {
      mapLibre.markers.push(this.marker);
      return this;
    }
    remove() {
      mapLibre.markers.splice(mapLibre.markers.indexOf(this.marker), 1);
    }
  },
  getVersion: () => 'test',
  setWorkerUrl: vi.fn(),
}));

const tbilisi: Place = {
  id: 'Q994',
  language: 'en',
  title: 'Tbilisi',
  longitude: 44.8,
  latitude: 41.7,
};

describe('EditMap', () => {
  let fixture: ComponentFixture<EditMap>;
  const lit = signal<readonly Trail[]>([]);
  let playback: ReturnType<typeof fakePlayback>;
  let isNew: (placeId: string) => boolean;
  /** How much of the map lies under the list, in pixels. */
  let covered: number;
  let isTouch: boolean;
  let layout: NoteLayout;

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    for (const key of Object.keys(mapLibre.paint)) delete mapLibre.paint[key];
    mapLibre.markers.length = 0;
    playback = fakePlayback();
    isNew = () => true;
    covered = 370;
    isTouch = false;
    layout = 'beside';
    vi.stubGlobal('matchMedia', (query: string) => {
      if (query.includes('pointer')) return { matches: isTouch };
      return { matches: layout === 'beside' || (layout === 'list' && query.includes('35rem')) };
    });
    // The test environment has no layout, so the notice gets its width from here.
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(
      () => mapLibre.container.clientWidth - covered,
    );
    TestBed.configureTestingModule({
      providers: [
        playback.provider,
        // What the note says is tested with the note.
        {
          provide: PlaceDetailsService,
          useValue: { loadAhead: () => undefined, load: () => of({ title: '', picture: null }) },
        },
        {
          provide: TrailService,
          useValue: {
            trails: lit,
            kept: signal(undefined),
            isNew: (placeId: string) => isNew(placeId),
            now: signal(new Date()),
            lastEdit: () => undefined,
          },
        },
      ],
    });
    await create();
  });

  const create = async () => {
    fixture = TestBed.createComponent(EditMap);
    fixture.componentRef.setInput('places', [tbilisi]);
    await setTrails();
  };
  const setTrails = async (...trails: Trail[]) => {
    lit.set(trails);
    fixture.componentRef.setInput('trails', trails);
    await fixture.whenStable();
  };

  const finishLoading = async () => {
    await fire('style.load');
  };
  const fire = async (name: string, event: object = { point: { x: 100, y: 100 } }) => {
    const [, listener] = mapLibre.map.on.mock.calls.find(([event]) => event === name)!;
    listener(event);
    await fixture.whenStable();
  };
  /** Moves the pointer over the dot of this place, or over an empty part of the map. */
  const pointAt = (place?: Place) => {
    const places = fixture.componentInstance.places();
    if (place && !places.includes(place)) {
      fixture.componentRef.setInput('places', [...places, place]);
    }
    const dots = place ? [{ properties: { placeId: place.id } }] : [];
    mapLibre.map.queryRenderedFeatures.mockReturnValue(dots);
    return fire('mousemove');
  };
  const drawn = (source: keyof typeof mapLibre.sources) =>
    mapLibre.sources[source].setData.mock.lastCall?.[0].features;
  const isOn = (light: 'light-1' | 'light-2') => mapLibre.paint[`${light}-line line-opacity`] === 1;
  /** The longitudes of the places that the line of the lit trail goes through. */
  const line = (): number[] | undefined => {
    const light = (['light-1', 'light-2'] as const).find(isOn);
    if (!light) return undefined;
    const curves: number[][][] = drawn(light)
      .map(({ geometry }: { geometry: { coordinates: number[][] } }) => geometry.coordinates)
      .filter(([first]: unknown[]) => Array.isArray(first));
    return [curves[0][0][0], ...curves.map((curve) => curve[curve.length - 1][0])];
  };

  it('draws places found before the map finished loading', async () => {
    expect(mapLibre.sources.dots.setData).not.toHaveBeenCalled();
    await finishLoading();

    expect(drawn('dots')).toHaveLength(1);
    expect(drawn('dots')[0].geometry).toEqual({ type: 'Point', coordinates: [44.8, 41.7] });
  });

  it('keeps every point of the line, so that curves have no corners', async () => {
    await finishLoading();
    const smooth = expect.objectContaining({ tolerance: 0 });
    expect(mapLibre.map.addSource).toHaveBeenCalledWith('light-1', smooth);
    expect(mapLibre.map.addSource).toHaveBeenCalledWith('light-2', smooth);
  });

  it('draws new places as they are found', async () => {
    await finishLoading();
    fixture.componentRef.setInput('places', [
      tbilisi,
      { ...tbilisi, id: 'Q25475', title: 'Batumi' },
    ]);
    await fixture.whenStable();

    expect(drawn('dots')).toHaveLength(2);
  });

  describe('without a map', () => {
    const page = () => fixture.nativeElement as HTMLElement;
    const notice = () => page().querySelector('.notice p')?.textContent;
    const fail = () => fire('error', { error: new Error('Failed to fetch') });
    const receiveTile = () => fire('sourcedata', { sourceId: 'openmaptiles', tile: {} });
    const trail = { editor: 'A', stops: [{ place: tbilisi, time: new Date() }] };
    beforeEach(() => vi.spyOn(console, 'error').mockReturnValue());
    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    it('says that it could not be loaded, and loads it again on request', async () => {
      expect(notice()).toBeUndefined();
      await fail();
      expect(notice()).toBe('The map could not be loaded.');

      page().querySelector<HTMLElement>('.notice button')!.click();
      await fixture.whenStable();
      expect(notice()).toBeUndefined();
      expect(mapLibre.map.setStyle).toHaveBeenCalledTimes(1);
      await finishLoading();
      expect(drawn('dots')).toHaveLength(1);
    });

    it('starts from nothing when it loads again after some of it had loaded', async () => {
      await finishLoading();
      await setTrails(trail);
      TestBed.inject(HighlightService).hovered.set('A');
      await fixture.whenStable();
      await fail();
      window.dispatchEvent(new Event('online'));
      await fixture.whenStable();
      mapLibre.paint['light-1-line line-opacity'] = 0;
      mapLibre.paint['light-2-line line-opacity'] = 0;
      fixture.componentRef.setInput('places', [tbilisi, { ...tbilisi, id: 'Q25475' }]);
      await finishLoading();

      expect(isOn('light-1') || isOn('light-2')).toBe(true);
      expect(mapLibre.markers).toEqual([]);
    });

    it('loads again when the connection is back, but only if it is missing', async () => {
      window.dispatchEvent(new Event('online'));
      expect(mapLibre.map.setStyle).not.toHaveBeenCalled();
      await fail();
      window.dispatchEvent(new Event('online'));
      expect(mapLibre.map.setStyle).toHaveBeenCalledTimes(1);
    });

    it('says nothing about a missing tile once there is a map', async () => {
      await fail();
      await fire('sourcedata', { sourceId: 'dots', tile: {} });
      await fire('sourcedata', { sourceId: 'openmaptiles' });
      expect(notice()).toBeDefined();
      await receiveTile();
      expect(notice()).toBeUndefined();
      await fail();
      expect(notice()).toBeUndefined();
    });

    it('does not look for dots before there are any', async () => {
      await pointAt(tbilisi);
      expect(mapLibre.map.queryRenderedFeatures).not.toHaveBeenCalled();
    });

    it('says that the browser cannot draw it, and still gives trails a turn', async () => {
      fixture.destroy();
      vi.useFakeTimers();
      vi.mocked(MapLibreMap).mockImplementationOnce(function () {
        throw new Error('WebGL2 is required');
      });
      lit.set([trail]);
      fixture = TestBed.createComponent(EditMap);
      fixture.componentRef.setInput('places', [tbilisi]);
      fixture.componentRef.setInput('trails', [trail]);
      fixture.componentRef.setInput('turns', ['A']);
      await vi.advanceTimersByTimeAsync(100);

      expect(notice()).toContain('This browser cannot draw the map.');
      expect(page().querySelector('.notice button')).toBeNull();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(TestBed.inject(HighlightService).trail()?.editor).toBe('A');
    });
  });

  /** What the map calculates for a place with these properties. */
  const evaluate = (layer: string, property: string, properties: object, zoom = 5) => {
    const [added] = mapLibre.map.addLayer.mock.calls.find(([{ id }]) => id === layer)!;
    const type = property.endsWith('color') ? 'color' : 'number';
    const spec = { type } as StylePropertySpecification;
    const { result, value } = createExpression(added.paint[property], type, spec);
    if (result === 'error') throw new Error(value.map(({ message }) => message).join());
    return value.evaluate({ zoom }, { type: 'Point', properties } as never);
  };

  it('keeps the dots soft, and only those of the lit trail strong', async () => {
    await finishLoading();
    const look = (properties: object) =>
      ['circle-opacity', 'circle-blur'].map((property) => evaluate('dots', property, properties));
    const inTrail = { color: '#fff', highlighted: false, dimmed: false };
    const single = { highlighted: false, dimmed: false };

    expect(look({ ...inTrail, highlighted: true })).toEqual([1, 0]);
    expect(look(inTrail)).toEqual([0.8, 0.4]);
    expect(look({ ...inTrail, dimmed: true })).toEqual([0.35, 0.4]);
    expect(look(single)).toEqual([0.45, 0]);
    expect(look({ ...single, dimmed: true })).toEqual([0.25, 0]);
  });

  describe('the size of the lights', () => {
    /** For a lit trail with this space and length, both in pixels. */
    const calculate = (layer: string, property: string, gap: number, span: number, zoom = 5) => {
      const world = 512 * 2 ** zoom;
      const properties = { gap: gap / world, span: span / world, highlighted: true, color: '#fff' };
      return evaluate(layer, property, properties, zoom);
    };
    beforeEach(() => finishLoading());

    it('shrinks with the space between places, within limits', () => {
      expect(calculate('light-1-glow', 'circle-radius', 100, 500)).toBeCloseTo(18);
      expect(calculate('light-1-glow', 'circle-radius', 16, 500)).toBeCloseTo(12);
      expect(calculate('light-1-glow', 'circle-radius', 1, 500)).toBeCloseTo(7);
      expect(calculate('light-1-line', 'line-color', 100, 500).a).toBeCloseTo(0.8);
      expect(calculate('light-1-line', 'line-color', 1, 500).a).toBeCloseTo(0.5);
    });

    it('is the same for the same space on the screen, however far out the map is', () => {
      for (const zoom of [1, 8, 14]) {
        expect(calculate('dots', 'circle-radius', 10, 500, zoom)).toBeCloseTo(3);
      }
    });

    it('shows a tiny trail as one full light', () => {
      expect(calculate('light-1-glow', 'circle-radius', 0, 0)).toBeCloseTo(18);
      expect(calculate('light-2-cores', 'circle-radius', 0, 0)).toBeCloseTo(2.4);
    });
  });

  describe('fading', () => {
    const at = (id: string, longitude: number) => ({ ...tbilisi, id, longitude });
    const trail = (editor: string, ...places: Place[]) => ({
      editor,
      stops: places.map((place) => ({ place, time: new Date() })),
    });
    const point = async (editor?: string) => {
      TestBed.inject(HighlightService).hovered.set(editor);
      await fixture.whenStable();
    };
    const duration = () => mapLibre.paint['light-1-glow circle-opacity-transition'];
    beforeEach(async () => {
      await setTrails(trail('A', at('P', 1), at('L', 2)), trail('B', at('F', 3), at('S', 4)));
      await finishLoading();
    });

    it('lets one trail go out while the next one lights up', async () => {
      await point('A');
      const [first, second] = isOn('light-1')
        ? (['light-1', 'light-2'] as const)
        : (['light-2', 'light-1'] as const);
      const before = drawn(first);

      await point('B');
      expect([isOn(first), isOn(second)]).toEqual([false, true]);
      // The old trail stays where it is while it fades.
      expect(drawn(first)).toBe(before);
      for (const part of ['line line', 'glow circle', 'cores circle']) {
        expect(mapLibre.paint[`${first}-${part}-opacity`]).toBe(0);
        expect(mapLibre.paint[`${second}-${part}-opacity`]).toBe(1);
      }

      await point();
      expect([isOn(first), isOn(second)]).toEqual([false, false]);
    });

    it('takes a moment, or none without motion', async () => {
      await point('A');
      expect(duration()).toEqual({ duration: 700, delay: 0 });
      TestBed.inject(MotionService).toggle();
      await point('B');
      expect(duration()).toEqual({ duration: 0, delay: 0 });
    });

    it('does not start again when the lit trail grows', async () => {
      await point('A');
      mapLibre.map.setPaintProperty.mockClear();
      await setTrails(trail('A', at('P', 1), at('L', 2), at('F', 3)));
      expect(line()).toEqual([1, 2, 3]);
      expect(mapLibre.map.setPaintProperty).not.toHaveBeenCalled();
    });
  });

  describe('new places', () => {
    const batumi = { ...tbilisi, id: 'Q25475', longitude: 41.6 };
    const kutaisi = { ...tbilisi, id: 'Q172415', longitude: 42.7 };
    const show = async (...places: Place[]) => {
      fixture.componentRef.setInput('places', places);
      await fixture.whenStable();
    };
    afterEach(() => vi.restoreAllMocks());

    it('light up once, larger and in its colour when they are in a trail', async () => {
      await finishLoading();
      await setTrails({ editor: 'A', stops: [{ place: batumi, time: new Date() }] });
      await show(tbilisi, batumi, kutaisi);

      const [inTrail, single] = mapLibre.markers;
      expect(mapLibre.markers.map(({ at }) => at)).toEqual([
        [41.6, 41.7],
        [42.7, 41.7],
      ]);
      expect(inTrail.element.className).toBe('new-place in-trail');
      expect(inTrail.element.style.getPropertyValue('--color')).toBe(trailColor('A'));
      expect(single.element.className).toBe('new-place');

      inTrail.element.dispatchEvent(new Event('animationend'));
      single.element.dispatchEvent(new Event('animationend'));
      await show(batumi, tbilisi, kutaisi);
      expect(mapLibre.markers).toEqual([]);
    });

    it('do not light up when the map loads after them', async () => {
      await show(tbilisi, batumi, kutaisi);
      await finishLoading();
      expect(mapLibre.markers).toEqual([]);
    });

    it('do not light up when they are old and only arrive late', async () => {
      await finishLoading();
      isNew = (placeId) => placeId === kutaisi.id;
      await show(tbilisi, batumi, kutaisi);
      expect(mapLibre.markers.map(({ at }) => at)).toEqual([[42.7, 41.7]]);
    });

    it('do not light up during the opening playback, without motion or in a hidden tab', async () => {
      await finishLoading();
      playback.playhead.set(new Date());
      await show(tbilisi, batumi);
      playback.playhead.set(null);
      await show(tbilisi, batumi);
      expect(mapLibre.markers).toEqual([]);

      TestBed.inject(MotionService).toggle();
      await show(tbilisi, batumi, kutaisi);
      TestBed.inject(MotionService).toggle();
      expect(mapLibre.markers).toEqual([]);

      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      await show(tbilisi);
      await show(tbilisi, batumi);
      expect(mapLibre.markers).toEqual([]);
    });
  });

  describe('places that leave', () => {
    const batumi = { ...tbilisi, id: 'Q25475', longitude: 41.6 };
    const trailA = { editor: 'A', stops: [{ place: batumi, time: new Date() }] };
    /** Nothing on the map is new here, so every element on it is a place that leaves. */
    const show = async (places: Place[], ...trails: Trail[]) => {
      fixture.componentRef.setInput('places', places);
      await setTrails(...trails);
    };
    const looks = () =>
      mapLibre.markers.map(({ element: { className, style }, at }) => [
        className,
        at?.[0],
        ...['--size', '--core', '--color', '--opacity'].map((name) => style.getPropertyValue(name)),
      ]);
    beforeEach(async () => {
      isNew = () => false;
      await finishLoading();
    });
    afterEach(() => vi.restoreAllMocks());

    it('fade out as a copy of their dot, and are gone after that', async () => {
      await show([tbilisi, batumi], trailA);
      await show([]);
      expect(looks()).toEqual([
        ['old-place', 44.8, '4px', '100%', '#f1e6c8', '0.45'],
        ['old-place', 41.6, '7px', '60%', trailColor('A'), '0.8'],
      ]);

      for (const { element } of [...mapLibre.markers]) {
        element.dispatchEvent(new Event('animationend'));
      }
      expect(mapLibre.markers).toEqual([]);
    });

    it('start as faint as they were while another trail is lit', async () => {
      const kutaisi = { ...tbilisi, id: 'Q172415', longitude: 42.7 };
      const trailB = { editor: 'B', stops: [{ place: kutaisi, time: new Date() }] };
      await show([tbilisi, batumi, kutaisi], trailA, trailB);
      TestBed.inject(HighlightService).hovered.set('B');
      await fixture.whenStable();
      await show([kutaisi], trailB);
      expect(looks().map((look) => look.at(-1))).toEqual(['0.25', '0.35']);
    });

    it('are gone at once during the opening playback, without motion or in a hidden tab', async () => {
      playback.playhead.set(new Date());
      await show([]);
      playback.playhead.set(null);
      await show([tbilisi]);

      TestBed.inject(MotionService).toggle();
      await show([]);
      await show([tbilisi]);
      TestBed.inject(MotionService).toggle();

      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      await show([]);
      expect(mapLibre.markers).toEqual([]);
    });
  });

  describe('the view of the world', () => {
    const viewOn = (clientWidth: number) => {
      mapLibre.container.clientWidth = clientWidth;
      fixture = TestBed.createComponent(EditMap);
      fixture.componentRef.setInput('places', []);
      fixture.componentRef.setInput('trails', []);
      TestBed.tick();
      return mapLibre.map.jumpTo.mock.lastCall?.[0];
    };
    afterEach(() => {
      mapLibre.container.clientWidth = 1000;
    });

    it('shows every continent once, next to the list', () => {
      for (const width of [1280, 1600, 2560]) {
        const { zoom, padding } = viewOn(width);
        expect(padding.right).toBe(370);
        const degrees = ((width - 370) / (512 * 2 ** zoom)) * 360;
        // From Alaska's coast to New Guinea, and never the whole way around.
        expect(degrees).toBeCloseTo(288);
      }
    });

    it('uses the whole width on phones, without going too far out', () => {
      covered = 0;
      expect(viewOn(390)).toMatchObject({ zoom: 1, padding: { right: 0 } });
    });

    it('keeps its place when the list moves away from the map, as on a turned phone', async () => {
      mapLibre.map.jumpTo.mockClear();
      await fire('resize');
      expect(mapLibre.map.jumpTo).not.toHaveBeenCalled();

      covered = 0;
      await fire('resize');
      await fire('resize');
      expect(mapLibre.map.jumpTo.mock.calls).toEqual([
        [{ center: mapLibre.center, padding: { top: 0, bottom: 0, left: 0, right: 0 } }],
      ]);
      expect(mapLibre.map.fitBounds).not.toHaveBeenCalled();
      expect(mapLibre.map.flyTo).not.toHaveBeenCalled();
    });

    it('fits a chosen trail in again after that', async () => {
      await setTrails({ editor: 'A', stops: [{ place: tbilisi, time: new Date() }] });
      TestBed.inject(HighlightService).selected.set('A');
      covered = 0;
      await fire('resize');
      expect(mapLibre.map.fitBounds).toHaveBeenCalledTimes(1);
    });
  });

  describe('choosing a dot', () => {
    // On the screen, these are at 448,417 and 441,420.
    const gori: Place = { ...tbilisi, id: 'Q25475', title: 'Gori', longitude: 44.1, latitude: 42 };
    const name = () => page().querySelector<HTMLElement>('.pointed span');
    const page = () => fixture.nativeElement as HTMLElement;
    /** Moves the mouse there, where the map finds these places. */
    const moveTo = (x: number, y: number, ...found: Place[]) => {
      const dots = found.map(({ id }) => ({ properties: { placeId: id } }));
      mapLibre.map.queryRenderedFeatures.mockReturnValue(dots);
      return fire('mousemove', { point: { x, y } });
    };
    const show = async (...places: Place[]) => {
      fixture.componentRef.setInput('places', places);
      await finishLoading();
    };

    it('takes the nearest one, and shows its name', async () => {
      // Leaves enough room for the note.
      covered = 200;
      await show(tbilisi, gori);
      await moveTo(446, 418, gori, tbilisi);
      expect(name()?.textContent?.trim()).toBe('Tbilisi');
      expect(name()?.lang).toBe('en');
      await moveTo(442, 418, tbilisi, gori);
      expect(name()?.textContent?.trim()).toBe('Gori');

      await fire('click', { point: { x: 442, y: 418 } });
      expect(TestBed.inject(HighlightService).opened()?.place).toBe(gori);
      // The note has the name now.
      expect(name()).toBeNull();
    });

    it('looks further around a finger, which needs no name', async () => {
      await show(tbilisi);
      await moveTo(440, 420, tbilisi);
      const area = () => (mapLibre.map.queryRenderedFeatures.mock.lastCall as unknown[])[0];
      expect(area()).toEqual([
        [428, 408],
        [452, 432],
      ]);
      await moveTo(0, 0);
      isTouch = true;
      await moveTo(440, 420, tbilisi);
      expect(area()).toEqual([
        [416, 396],
        [464, 444],
      ]);
      expect(name()).toBeNull();
    });

    it('hides the name off the dot, off the map, and while the map moves', async () => {
      await show(tbilisi);
      const point = () => moveTo(446, 418, tbilisi);
      await point();
      await moveTo(100, 100);
      expect(name()).toBeNull();
      await point();
      await fire('mouseout');
      expect(name()).toBeNull();
      await point();
      await fire('movestart', {});
      expect(name()).toBeNull();
      mapLibre.map.isMoving.mockReturnValue(true);
      await point();
      expect(name()).toBeNull();
      mapLibre.map.isMoving.mockReturnValue(false);
    });

    it('hides the name when its dot leaves the map', async () => {
      await show(tbilisi);
      await moveTo(446, 418, tbilisi);
      fixture.componentRef.setInput('places', [gori]);
      await fixture.whenStable();
      expect(name()).toBeNull();
    });

    it('keeps the name on the map', async () => {
      // The free part is 630 pixels wide.
      const at = (longitude: number, latitude: number) => ({ ...tbilisi, longitude, latitude });
      const shiftOf = async (place: Place) => {
        await show(place);
        await moveTo(0, 0);
        await moveTo(1, 1, place);
        return name()?.style.getPropertyValue('--shift');
      };
      expect(await shiftOf(at(30, 40))).toBe('0px');
      expect(await shiftOf(at(60, 40))).toBe('-116px');
      expect(await shiftOf(at(10, 40))).toBe('46px');
      expect(page().querySelector('.pointed.below')).toBeNull();
      await shiftOf(at(30, 5));
      expect(page().querySelector('.pointed.below')).not.toBeNull();
    });
  });

  describe('highlighting', () => {
    const at = (id: string, longitude: number) => ({ ...tbilisi, id, longitude });
    const [porto, lisbon, faro, sagres] = [at('P', 1), at('L', 2), at('F', 3), at('S', 4)];
    const trail = (editor: string, ...places: Place[]) => ({
      editor,
      stops: places.map((place) => ({ place, time: new Date() })),
    });

    beforeEach(async () => {
      await setTrails(trail('A', porto, lisbon), trail('B', faro, sagres));
      await finishLoading();
    });

    const choose = async (editor: string) => {
      TestBed.inject(HighlightService).selected.set(editor);
      await fixture.whenStable();
    };

    it('shows the line of the trail being pointed at, and only that one', async () => {
      expect(line()).toBeUndefined();

      await pointAt(lisbon);
      expect(line()).toEqual([1, 2]);
      expect(mapLibre.canvas.style.cursor).toBe('pointer');

      await pointAt(faro);
      expect(line()).toEqual([3, 4]);

      await pointAt();
      expect(line()).toBeUndefined();
      expect(mapLibre.canvas.style.cursor).toBe('');
    });

    it('clears the line when the pointer leaves the map', async () => {
      await pointAt(porto);
      await fire('mouseout');
      expect(line()).toBeUndefined();
    });

    it('keeps a chosen trail until an empty part of the map is clicked', async () => {
      await choose('A');
      await pointAt();
      expect(line()).toEqual([1, 2]);

      await fire('click');
      expect(line()).toBeUndefined();
    });

    it('flies to a chosen trail, and back to the world when it is closed', async () => {
      await choose('A');
      const latitude = tbilisi.latitude;
      expect(mapLibre.map.fitBounds.mock.calls).toEqual([
        [[1, latitude, 2, latitude], expect.objectContaining({ duration: 3000, maxZoom: 14 })],
      ]);
      expect(mapLibre.map.flyTo).not.toHaveBeenCalled();

      await pointAt();
      await fire('click');
      expect(mapLibre.map.flyTo.mock.calls).toEqual([
        [{ ...mapLibre.map.jumpTo.mock.lastCall?.[0], duration: 3000 }],
      ]);
    });

    it('flies to a trail chosen in the list, but not again when it grows', async () => {
      const { selected } = TestBed.inject(HighlightService);
      selected.set('A');
      await fixture.whenStable();
      expect(mapLibre.map.fitBounds).toHaveBeenCalledTimes(1);
      await setTrails(trail('A', porto, lisbon, faro));
      expect(mapLibre.map.fitBounds).toHaveBeenCalledTimes(1);

      // Somebody may have moved the map away since.
      selected.set('A');
      await fixture.whenStable();
      expect(mapLibre.map.fitBounds).toHaveBeenCalledTimes(2);
    });

    describe('without motion', () => {
      const toggle = async () => {
        TestBed.inject(MotionService).toggle();
        await fixture.whenStable();
      };
      const select = async (editor?: string) => {
        TestBed.inject(HighlightService).selected.set(editor);
        await fixture.whenStable();
      };
      const jump = expect.objectContaining({ duration: 0 });
      afterEach(() => mapLibre.map.isMoving.mockReturnValue(false));

      it('jumps to a trail and back', async () => {
        await toggle();
        await select('A');
        expect(mapLibre.map.fitBounds.mock.calls).toEqual([[expect.anything(), jump]]);
        await select();
        expect(mapLibre.map.flyTo.mock.calls).toEqual([[jump]]);
      });

      it('does not glide on after dragging', async () => {
        expect(mapLibre.map.dragPan.enable).toHaveBeenLastCalledWith(undefined);
        await toggle();
        expect(mapLibre.map.dragPan.enable).toHaveBeenLastCalledWith({ maxSpeed: 0 });
        await toggle();
        expect(mapLibre.map.dragPan.enable).toHaveBeenLastCalledWith(undefined);
      });

      it('arrives at once when it is turned off during a flight', async () => {
        mapLibre.map.isMoving.mockReturnValue(true);
        await select('A');
        await toggle();
        expect(mapLibre.map.fitBounds).toHaveBeenCalledTimes(2);
        expect(mapLibre.map.fitBounds).toHaveBeenLastCalledWith(expect.anything(), jump);

        await toggle();
        await select();
        await toggle();
        expect(mapLibre.map.flyTo).toHaveBeenCalledTimes(2);
        expect(mapLibre.map.flyTo).toHaveBeenLastCalledWith(jump);
      });

      it('leaves a map that lies still where it is', async () => {
        await select('A');
        await toggle();
        await toggle();
        expect(mapLibre.map.fitBounds).toHaveBeenCalledTimes(1);
        expect(mapLibre.map.flyTo).not.toHaveBeenCalled();
      });
    });

    it('goes back to the world when the chosen trail disappears', async () => {
      await choose('A');
      await setTrails(trail('B', faro, sagres));
      expect(mapLibre.map.flyTo).toHaveBeenCalledOnce();
    });

    it('leaves room for the caption below a trail, also on a small screen', async () => {
      const paddingOn = async (clientWidth: number, clientHeight: number) => {
        Object.assign(mapLibre.container, { clientWidth, clientHeight });
        TestBed.inject(HighlightService).selected.set('A');
        await fixture.whenStable();
        return (mapLibre.map.fitBounds.mock.lastCall as unknown[])[1];
      };
      expect(await paddingOn(400, 200)).toMatchObject({
        padding: { top: 30, bottom: 90, left: 60, right: 60 },
      });
      expect(await paddingOn(1000, 1000)).toMatchObject({
        padding: { top: 110, bottom: 180, left: 80, right: 80 },
      });
    });

    it('does not move the map without a click on a trail', async () => {
      await pointAt(porto);
      await pointAt();
      await fire('click');

      expect(mapLibre.map.fitBounds).not.toHaveBeenCalled();
      expect(mapLibre.map.flyTo).not.toHaveBeenCalled();
    });

    it('makes the line longer when its trail grows, and removes it with the trail', async () => {
      await pointAt(porto);
      await setTrails(trail('A', porto, lisbon, faro));
      expect(line()).toEqual([1, 2, 3]);

      await setTrails(trail('B', faro, sagres));
      expect(line()).toBeUndefined();
    });
  });

  describe('highlighting by itself', () => {
    const trail = (editor: string, ...longitudes: number[]): Trail => ({
      editor,
      stops: longitudes.map((longitude) => ({
        place: { ...tbilisi, id: `${editor}${longitude}`, longitude },
        time: new Date(),
      })),
    });
    const wait = async (seconds: number) => {
      vi.advanceTimersByTime(seconds * 1000);
      await fixture.whenStable();
    };
    const touch = async (type = 'mousedown') => {
      const container = (fixture.nativeElement as HTMLElement).querySelector('.map')!;
      container.dispatchEvent(new Event(type));
      await fixture.whenStable();
    };
    const start = async (trails: Trail[], turns = trails.map(({ editor }) => editor)) => {
      await setTrails(...trails);
      fixture.componentRef.setInput('turns', turns);
      await finishLoading();
      await wait(0);
    };

    beforeEach(async () => {
      fixture.destroy();
      vi.clearAllMocks();
      // RxJS timers use intervals. Angular's own timers have to stay real.
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      // The turns start together with the map.
      await create();
    });
    afterEach(() => vi.useRealTimers());

    const [a, b, c] = [trail('A', 1, 11), trail('B', 2, 12), trail('C', 3, 13)];

    it('lights up one trail after another, and starts over at the end', async () => {
      await start([a, b]);
      expect(line()).toEqual([1, 11]);
      await wait(5);
      expect(line()).toEqual([2, 12]);
      await wait(5);
      expect(line()).toEqual([1, 11]);
    });

    it('follows the given order', async () => {
      await start([a, b, c], ['C', 'A']);
      expect(line()).toEqual([3, 13]);
      await wait(5);
      expect(line()).toEqual([1, 11]);
      await wait(5);
      expect(line()).toEqual([3, 13]);
    });

    it('stops when the map is touched, and carries on 20 seconds later', async () => {
      await start([a, b, c]);
      await touch();
      expect(line()).toBeUndefined();

      await wait(19);
      await touch();
      await wait(19);
      expect(line()).toBeUndefined();
      await wait(1);
      expect(line()).toEqual([2, 12]);
    });

    it('is not stopped by mouse movement, but waits after somebody looked at a trail', async () => {
      await start([a, b, c]);
      await touch('mousemove');
      expect(line()).toEqual([1, 11]);

      await pointAt(c.stops[0].place);
      expect(line()).toEqual([3, 13]);
      await wait(25);
      expect(line()).toEqual([3, 13]);
      await pointAt();
      await wait(19);
      expect(line()).toBeUndefined();
      await wait(1);
      expect(line()).toBeDefined();
    });

    it('waits just as long after a trail in the list was closed', async () => {
      await start([a, b, c]);
      const { selected } = TestBed.inject(HighlightService);
      selected.set('C');
      await wait(8);
      expect(line()).toEqual([3, 13]);
      selected.set(undefined);
      await wait(0);
      await wait(19);
      expect(line()).toBeUndefined();
      await wait(1);
      expect(line()).toBeDefined();
    });

    it('carries on when a clicked trail has disappeared', async () => {
      await start([a, b]);
      await pointAt(a.stops[0].place);
      await fire('click');
      await setTrails(b);
      fixture.componentRef.setInput('turns', ['B']);
      await wait(20);
      expect(line()).toEqual([2, 12]);
    });

    it('never moves the map', async () => {
      await start([a, b]);
      await wait(10);
      expect(mapLibre.map.fitBounds).not.toHaveBeenCalled();
      expect(mapLibre.map.flyTo).not.toHaveBeenCalled();
    });

    it('gives small trails a turn, but skips those off the screen', async () => {
      await start([trail('small', 1, 1.1), trail('outside', -50, -20), a]);
      expect(line()).toEqual([1, 1.1]);
      await wait(5);
      expect(line()).toEqual([1, 11]);
    });

    it('skips trails hidden behind the list', async () => {
      // The map is 1000 pixels wide, and the list covers the last 370.
      await start([trail('hidden', 70, 80), trail('partly', 62, 70)]);
      expect(line()).toEqual([62, 70]);
    });

    it('does nothing until it is given turns, or without trails', async () => {
      await start([a], []);
      expect(line()).toBeUndefined();

      fixture.componentRef.setInput('turns', ['A']);
      await wait(5);
      expect(line()).toEqual([1, 11]);

      await setTrails();
      await wait(5);
      expect(line()).toBeUndefined();
    });
  });

  describe('the note', () => {
    const at = (id: string, longitude: number, latitude = 40) => ({
      ...tbilisi,
      id,
      longitude,
      latitude,
    });
    const [near, far, under] = [at('near', 60), at('far', 80), at('under', 20)];
    const trail: Trail = {
      editor: 'A',
      stops: [near, far].map((place) => ({ place, time: new Date() })),
    };
    let highlight: HighlightService;
    beforeEach(async () => {
      // Leaves 1070 pixels beside the list.
      mapLibre.container.clientWidth = 1440;
      highlight = TestBed.inject(HighlightService);
      await setTrails(trail);
      fixture.componentRef.setInput('places', [near, far, under]);
      await finishLoading();
    });
    afterEach(() => {
      mapLibre.container.clientWidth = 1000;
      mapLibre.view.zoom = 2;
    });
    const note = () => (fixture.nativeElement as HTMLElement).querySelector('app-place-note');
    const click = async (place?: Place) => {
      await pointAt(place);
      await fire('click');
    };
    const { map } = mapLibre;

    it('opens with a click on any dot, and closes one step at a time', async () => {
      await click(far);
      expect(note()).not.toBeNull();
      expect(highlight.opened()).toMatchObject({ place: far, editor: 'A' });
      await click();
      expect(note()).toBeNull();
      expect(highlight.selected()).toBe('A');
      await click();
      expect(highlight.selected()).toBeUndefined();

      await click(under);
      expect(highlight.opened()).toMatchObject({ place: under, editor: undefined });
    });

    it('shows that single edits can be clicked too', async () => {
      await pointAt(under);
      expect(mapLibre.canvas.style.cursor).toBe('pointer');
      await pointAt();
      expect(mapLibre.canvas.style.cursor).toBe('');
    });

    describe('on a phone', () => {
      const hold = (how: 'upright' | 'on its side') => {
        const [clientWidth, clientHeight] = how === 'upright' ? [390, 300] : [840, 340];
        Object.assign(mapLibre.container, { clientWidth, clientHeight });
        covered = how === 'upright' ? 0 : 360;
        layout = how === 'upright' ? 'below' : 'list';
      };
      afterEach(() => {
        mapLibre.container.clientHeight = 1000;
      });
      const close = [near, at('next', 61)].map((place) => ({ place, time: new Date() }));

      it('keeps the dot of a trail in the strip above it', async () => {
        hold('upright');
        await setTrails({ ...trail, stops: close });
        await click(near);
        const flight = map.flyTo.mock.lastCall?.[0];
        expect(flight.offset[0]).toBe(0);
        // In a strip of 168 pixels, 71 below its upper edge. The middle of the map is at 150.
        expect(flight.offset[1]).toBeCloseTo(-79.4, 1);
        // The next place is 130 pixels away instead of 220, or it would be off the screen.
        expect(flight.zoom).toBeCloseTo(6.51, 1);
      });

      it('has the dot of a trail in the middle beside it', async () => {
        hold('on its side');
        await click(near);
        expect(map.flyTo.mock.lastCall?.[0].offset).toEqual([0, 0]);
      });

      it('only moves the map up for a single edit that it would cover', async () => {
        mapLibre.view.zoom = 9;
        hold('upright');
        await click(at('high', 20, 9));
        highlight.open(at('high', 20, 9));
        await fixture.whenStable();
        expect(map.panBy).not.toHaveBeenCalled();
        // From 200 pixels to 98, which is 70 above the note.
        highlight.open(at('low', 20, 20));
        await fixture.whenStable();
        expect(map.panBy.mock.calls).toEqual([[[0, expect.closeTo(102)], { duration: 700 }]]);

        hold('on its side');
        highlight.open(at('low', 20, 30));
        await fixture.whenStable();
        expect(map.panBy).toHaveBeenCalledOnce();
      });

      it('flies to a single edit, into the strip above the note', async () => {
        hold('upright');
        highlight.open(at('low', 20, 20));
        await fixture.whenStable();
        expect(map.panBy).not.toHaveBeenCalled();
        const [flight] = map.flyTo.mock.lastCall!;
        expect(flight).toMatchObject({ center: [20, 20], zoom: 8 });
        expect(flight.offset[1]).toBeCloseTo(-79.4, 1);
      });

      it('stays clear of the dot when the phone is turned', async () => {
        mapLibre.view.zoom = 9;
        hold('on its side');
        await fire('resize');
        highlight.open(at('low', 20, 20));
        await fixture.whenStable();
        expect(map.panBy).not.toHaveBeenCalled();
        hold('upright');
        await fire('resize');
        expect(map.panBy).toHaveBeenCalledOnce();
      });
    });

    it('flies to the places of a trail, into the middle of the free part', async () => {
      await click(near);
      expect(map.fitBounds).not.toHaveBeenCalled();
      // The hop of 20 degrees would need a zoom of 2.95, which is too far out.
      const flight = { center: [60, 40], zoom: 5, offset: [192, 0], duration: 1_600 };
      expect(map.flyTo.mock.calls).toEqual([[flight]]);

      // Off the screen, so it takes longer.
      const outside = at('outside', 120);
      await setTrails({ ...trail, stops: [...trail.stops, { place: outside, time: new Date() }] });
      highlight.open(outside, 'A');
      await fixture.whenStable();
      expect(map.flyTo.mock.lastCall?.[0]).toMatchObject({ center: [120, 40], duration: 3_000 });
      expect(map.flyTo).toHaveBeenCalledTimes(2);

      await click();
      expect(map.fitBounds).toHaveBeenCalledOnce();
    });

    it('comes closer to places close together, but not too close', async () => {
      const zoomFor = async (degrees: number) => {
        const stops = [near, at('next', 60 + degrees)].map((place) => ({
          place,
          time: new Date(),
        }));
        await setTrails({ ...trail, stops });
        highlight.selected.set(undefined);
        highlight.open(near, 'A');
        await fixture.whenStable();
        return map.flyTo.mock.lastCall?.[0].zoom;
      };
      // One degree is 1.42 pixels wide at zoom 0, and should be 220.
      expect(await zoomFor(1)).toBeCloseTo(7.27, 1);
      expect(await zoomFor(0.001)).toBe(13);
    });

    it('jumps without motion', async () => {
      TestBed.inject(MotionService).toggle();
      await click(near);
      expect(map.flyTo.mock.lastCall?.[0]).toMatchObject({ center: [60, 40], duration: 0 });
    });

    it('goes the short way to a place on the other side of the Pacific', async () => {
      mapLibre.center.lng = 170;
      highlight.open(at('Los Angeles', -118), 'A');
      await fixture.whenStable();
      expect(map.flyTo.mock.lastCall?.[0].center).toEqual([242, 40]);
      mapLibre.center.lng = 0;
    });

    describe('about a single edit', () => {
      const closer = { center: [20, 40], zoom: 8, offset: [192, 0], duration: 3_000 };
      const back = { center: mapLibre.center, zoom: 2, duration: 3_000 };
      const moveByHand = () => fire('movestart', { originalEvent: new Event('mousemove') });

      it('flies to it, and back to where the map was after that', async () => {
        await click(under);
        expect(map.flyTo.mock.calls).toEqual([[closer]]);
        mapLibre.view.zoom = 8;
        await click();
        expect(map.flyTo.mock.calls).toEqual([[closer], [back]]);

        // Only once.
        highlight.selected.set(undefined);
        await fixture.whenStable();
        expect(map.flyTo).toHaveBeenCalledTimes(2);
      });

      it('also goes back after another one nearby, and if the visitor looked around', async () => {
        await click(under);
        // The end of the flight can be off by a hair.
        mapLibre.view.zoom = 7.9999;
        await moveByHand();
        highlight.open(at('clear', 60));
        await fixture.whenStable();
        expect(map.flyTo).toHaveBeenCalledOnce();
        await click();
        expect(map.flyTo.mock.lastCall).toEqual([back]);
      });

      it('jumps there and back without motion', async () => {
        TestBed.inject(MotionService).toggle();
        await click(under);
        mapLibre.view.zoom = 8;
        await click();
        const without = { duration: 0 };
        expect(map.flyTo.mock.calls).toEqual([
          [{ ...closer, ...without }],
          [{ ...back, ...without }],
        ]);
      });

      it('goes back to the world when it was opened from a trail', async () => {
        await click(near);
        mapLibre.view.zoom = 9;
        map.flyTo.mockClear();
        highlight.open(at('clear', 60));
        await fixture.whenStable();
        expect(map.flyTo).not.toHaveBeenCalled();
        await click();
        expect(map.flyTo).toHaveBeenCalledOnce();
        expect(map.flyTo.mock.lastCall?.[0].zoom).toBeLessThan(3);
      });

      describe('when the map is already close', () => {
        beforeEach(() => {
          mapLibre.view.zoom = 9;
        });

        it('does not move the map if its dot is clear', async () => {
          highlight.open(at('clear', 60));
          await fixture.whenStable();
          await click();
          expect(map.panBy).not.toHaveBeenCalled();
          expect(map.flyTo).not.toHaveBeenCalled();
        });

        it('moves the map aside if it would cover its dot, and back after that', async () => {
          await click(under);
          expect(map.flyTo).not.toHaveBeenCalled();
          // From 200 pixels to 454, which is 70 beside the note.
          expect(map.panBy.mock.calls).toEqual([[[-254, 0], { duration: 700 }]]);
          await click();
          expect(map.flyTo.mock.calls).toEqual([[{ ...back, zoom: 9, duration: 700 }]]);
        });

        it('leaves the map where the visitor moved it', async () => {
          await click(under);
          // The map's own move does not count.
          await fire('movestart', {});
          await moveByHand();
          await click();
          expect(map.flyTo).not.toHaveBeenCalled();
        });
      });
    });

    describe('with →', () => {
      const press = async (key: string, options: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent('keydown', { key, cancelable: true, ...options });
        document.dispatchEvent(event);
        await fixture.whenStable();
        return event.defaultPrevented;
      };

      it('opens at the first place of the chosen trail, and goes on from there', async () => {
        expect(await press('ArrowRight')).toBe(false);
        expect(highlight.opened()).toBeUndefined();

        highlight.selected.set('A');
        for (const key of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
          expect(await press('ArrowRight', { [key]: true })).toBe(false);
        }
        expect(await press('ArrowLeft')).toBe(false);
        // Held for longer, it does not move the map instead.
        expect(await press('ArrowRight', { repeat: true })).toBe(true);
        expect(highlight.opened()).toBeUndefined();

        expect(await press('ArrowRight')).toBe(true);
        expect(highlight.opened()).toMatchObject({ place: near, editor: 'A' });
        expect(highlight.isKeyboardInNote()).toBe(true);
        await press('ArrowRight');
        expect(highlight.opened()?.place).toBe(far);
      });

      it('moves the map for those who went there with the keyboard', async () => {
        const page = fixture.nativeElement as HTMLElement;
        document.body.append(page);
        const canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        page.querySelector('.map')!.append(canvas);
        const isKeyboard = vi.spyOn(canvas, 'matches').mockReturnValue(true);
        highlight.selected.set('A');
        canvas.focus();
        expect(await press('ArrowRight')).toBe(false);

        // After a click on the map, the arrow starts the trail.
        canvas.blur();
        isKeyboard.mockReturnValue(false);
        canvas.focus();
        expect(await press('ArrowRight')).toBe(true);
        page.remove();
      });
    });

    it('stays joined to its dot while the map moves', async () => {
      const dot = () => fixture.componentInstance['dot']();
      await click(near);
      expect(dot()).toEqual({ x: 600, y: 400 });
      const before = map.project;
      map.project = () => ({ x: 700, y: 300 });
      await fire('move');
      expect(dot()).toEqual({ x: 700, y: 300 });
      map.project = before;
      await click();
      expect(dot()).toBeUndefined();
    });

    it('lets no other trail light up while somebody reads it', async () => {
      vi.useFakeTimers();
      highlight.open(under);
      fixture.componentRef.setInput('turns', ['A']);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(highlight.automatic()).toBeUndefined();
      highlight.stepBack();
      await vi.advanceTimersByTimeAsync(21_000);
      expect(highlight.automatic()).toBe('A');
      vi.useRealTimers();
    });
  });

  it('shows that the map is selected only to those who use the keyboard', async () => {
    const page = fixture.nativeElement as HTMLElement;
    const focusBy = async (isKeyboard: boolean) => {
      const target = document.createElement('canvas');
      page.append(target);
      vi.spyOn(target, 'matches').mockReturnValue(isKeyboard);
      target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      await fixture.whenStable();
      return page.classList.contains('by-keyboard');
    };
    expect(await focusBy(false)).toBe(false);
    expect(await focusBy(true)).toBe(true);
    expect(await focusBy(false)).toBe(false);
  });

  it('flies even if the system asks for less motion', () => {
    expect(vi.mocked(MapLibreMap).mock.lastCall?.[0]).toMatchObject({ reduceMotion: false });
  });

  it('removes the map when destroyed', () => {
    fixture.destroy();
    expect(mapLibre.map.remove).toHaveBeenCalledOnce();
  });
});
