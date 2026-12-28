import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StylePropertySpecification, createExpression } from '@maplibre/maplibre-gl-style-spec';
import { Map as MapLibreMap } from 'maplibre-gl';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { HighlightService } from '../../services/highlight-service';
import { MotionService } from '../../services/motion-service';
import { trailColor } from '../../services/trail-colors';
import { TrailService } from '../../services/trail-service';
import { fakePlayback } from '../../../testing';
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
    getCenter: () => 'the same place',
    isMoving: vi.fn(() => false),
    dragPan: { enable: vi.fn() },
    getStyle: () => ({ layers: [] }),
    setStyle: vi.fn(),
    remove: vi.fn(),
  };
  return { sources, paint, markers, map, canvas, container };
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

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    for (const key of Object.keys(mapLibre.paint)) delete mapLibre.paint[key];
    mapLibre.markers.length = 0;
    playback = fakePlayback();
    isNew = () => true;
    covered = 370;
    // The test environment has no layout, so the notice gets its width from here.
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(
      () => mapLibre.container.clientWidth - covered,
    );
    TestBed.configureTestingModule({
      providers: [
        playback.provider,
        {
          provide: TrailService,
          useValue: { trails: lit, isNew: (placeId: string) => isNew(placeId) },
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

  describe('the size of the lights', () => {
    /** What the map calculates for a lit trail with this space and length, both in pixels. */
    const calculate = (layer: string, property: string, gap: number, span: number, zoom = 5) => {
      const [added] = mapLibre.map.addLayer.mock.calls.find(([{ id }]) => id === layer)!;
      const type = property.endsWith('color') ? 'color' : 'number';
      const spec = { type } as StylePropertySpecification;
      const { result, value } = createExpression(added.paint[property], type, spec);
      if (result === 'error') throw new Error(value.map(({ message }) => message).join());
      const world = 512 * 2 ** zoom;
      const properties = { gap: gap / world, span: span / world, highlighted: true, color: '#fff' };
      return value.evaluate({ zoom }, { type: 'Point', properties } as never);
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
        ...['--size', '--color', '--opacity'].map((name) => style.getPropertyValue(name)),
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
        ['old-place', 44.8, '4px', '#f1e6c8', '0.45'],
        ['old-place', 41.6, '8px', trailColor('A'), '1'],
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
        [{ center: 'the same place', padding: { top: 0, bottom: 0, left: 0, right: 0 } }],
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

    it('keeps a clicked trail until an empty part of the map is clicked', async () => {
      await pointAt(porto);
      await fire('click');
      await pointAt();
      expect(line()).toEqual([1, 2]);

      await fire('click');
      expect(line()).toBeUndefined();
    });

    it('flies to a clicked trail, and back to the world when it is closed', async () => {
      await pointAt(porto);
      await fire('click');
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

    it('goes back to the world when the clicked trail disappears', async () => {
      await pointAt(porto);
      await fire('click');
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
