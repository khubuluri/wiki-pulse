import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StylePropertySpecification, createExpression } from '@maplibre/maplibre-gl-style-spec';
import { Map as MapLibreMap } from 'maplibre-gl';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { HighlightService } from '../../services/highlight-service';
import { MotionService } from '../../services/motion-service';
import { TrailService } from '../../services/trail-service';
import { EditMap } from './edit-map';

// MapLibre needs WebGL, which the test environment does not have.
const mapLibre = vi.hoisted(() => {
  const sources = { dots: { setData: vi.fn() }, line: { setData: vi.fn() } };
  const canvas = { style: { cursor: '' } };
  const container = { clientWidth: 1000, clientHeight: 1000 };
  const map = {
    on: vi.fn(),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    getSource: vi.fn((id: 'dots' | 'line') => sources[id]),
    queryRenderedFeatures: vi.fn((): unknown[] => []),
    getCanvas: () => canvas,
    getContainer: () => container,
    // One degree is ten pixels, with longitude 0 and latitude 0 in the top left corner.
    project: ([longitude, latitude]: number[]) => ({ x: longitude * 10, y: latitude * 10 }),
    fitBounds: vi.fn(),
    flyTo: vi.fn(),
    jumpTo: vi.fn(),
    isMoving: vi.fn(() => false),
    dragPan: { enable: vi.fn() },
    getStyle: () => ({ layers: [] }),
    remove: vi.fn(),
  };
  return { sources, map, canvas, container };
});

vi.mock('maplibre-gl', () => ({
  Map: vi.fn(function () {
    return mapLibre.map;
  }),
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

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [{ provide: TrailService, useValue: { trails: lit } }],
    });
    fixture = TestBed.createComponent(EditMap);
    fixture.componentRef.setInput('places', [tbilisi]);
    await setTrails();
  });

  const setTrails = async (...trails: Trail[]) => {
    lit.set(trails);
    fixture.componentRef.setInput('trails', trails);
    await fixture.whenStable();
  };

  const finishLoading = async () => {
    await fire('load');
  };
  const fire = async (name: string) => {
    const [, listener] = mapLibre.map.on.mock.calls.find(([event]) => event === name)!;
    listener({ point: { x: 100, y: 100 } });
    await fixture.whenStable();
  };
  /** Moves the pointer over the dot of this place, or over an empty part of the map. */
  const pointAt = (place?: Place) => {
    const dots = place ? [{ properties: { placeId: place.id } }] : [];
    mapLibre.map.queryRenderedFeatures.mockReturnValue(dots);
    return fire('mousemove');
  };
  const drawn = (source: 'dots' | 'line') =>
    mapLibre.sources[source].setData.mock.lastCall?.[0].features;
  /** The longitudes of the places that the line goes through. */
  const line = (): number[] | undefined => {
    const curves: number[][][] = (drawn('line') ?? []).map(
      ({ geometry }: { geometry: { coordinates: number[][] } }) => geometry.coordinates,
    );
    return curves.length
      ? [curves[0][0][0], ...curves.map((curve) => curve[curve.length - 1][0])]
      : undefined;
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
    expect(mapLibre.map.addSource).toHaveBeenCalledWith('line', smooth);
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

  describe('the size of the lights', () => {
    /** What the map calculates for a lit trail with this space and length, both in pixels. */
    const calculate = (layer: string, property: string, gap: number, span: number, zoom = 5) => {
      const [added] = mapLibre.map.addLayer.mock.calls.find(([{ id }]) => id === layer)!;
      const spec = { type: 'number' } as StylePropertySpecification;
      const { result, value } = createExpression(added.paint[property], 'number', spec);
      if (result === 'error') throw new Error(value.map(({ message }) => message).join());
      const world = 512 * 2 ** zoom;
      const properties = { gap: gap / world, span: span / world, highlighted: true, color: '#fff' };
      return value.evaluate({ zoom }, { type: 'Point', properties } as never);
    };
    beforeEach(() => finishLoading());

    it('shrinks with the space between places, within limits', () => {
      expect(calculate('glow', 'circle-radius', 100, 500)).toBeCloseTo(18);
      expect(calculate('glow', 'circle-radius', 16, 500)).toBeCloseTo(12);
      expect(calculate('glow', 'circle-radius', 1, 500)).toBeCloseTo(7);
      expect(calculate('line', 'line-opacity', 100, 500)).toBeCloseTo(0.8);
      expect(calculate('line', 'line-opacity', 1, 500)).toBeCloseTo(0.5);
    });

    it('is the same for the same space on the screen, however far out the map is', () => {
      for (const zoom of [1, 8, 14]) {
        expect(calculate('dots', 'circle-radius', 10, 500, zoom)).toBeCloseTo(3);
      }
    });

    it('shows a tiny trail as one full light', () => {
      expect(calculate('glow', 'circle-radius', 0, 0)).toBeCloseTo(18);
      expect(calculate('cores', 'circle-radius', 0, 0)).toBeCloseTo(2.4);
    });
  });

  describe('the view of the world', () => {
    const viewOn = (windowWidth: number, clientWidth: number) => {
      vi.stubGlobal('innerWidth', windowWidth);
      mapLibre.container.clientWidth = clientWidth;
      fixture = TestBed.createComponent(EditMap);
      fixture.componentRef.setInput('places', []);
      fixture.componentRef.setInput('trails', []);
      TestBed.tick();
      return mapLibre.map.jumpTo.mock.lastCall?.[0];
    };
    afterEach(() => {
      vi.unstubAllGlobals();
      mapLibre.container.clientWidth = 1000;
    });

    it('shows every continent once, next to the list', () => {
      for (const width of [1280, 1600, 2560]) {
        const { zoom, padding } = viewOn(width, width);
        expect(padding.right).toBe(370);
        const degrees = ((width - 370) / (512 * 2 ** zoom)) * 360;
        // From Alaska's coast to New Guinea, and never the whole way around.
        expect(degrees).toBeCloseTo(288);
      }
    });

    it('uses the whole width on phones, without going too far out', () => {
      expect(viewOn(390, 390)).toMatchObject({ zoom: 1, padding: { right: 0 } });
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

    // RxJS timers use intervals. Angular's own timers have to stay real.
    beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] }));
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

    it('stops when the map is touched, and carries on ten seconds later', async () => {
      await start([a, b, c]);
      await touch();
      expect(line()).toBeUndefined();

      await wait(9);
      await touch();
      await wait(9);
      expect(line()).toBeUndefined();
      await wait(1);
      expect(line()).toEqual([2, 12]);
    });

    it('is not stopped by mouse movement, only covered by the trail being pointed at', async () => {
      await start([a, b, c]);
      await touch('mousemove');
      expect(line()).toEqual([1, 11]);

      await pointAt(c.stops[0].place);
      expect(line()).toEqual([3, 13]);
      await wait(5);
      expect(line()).toEqual([3, 13]);
      await pointAt();
      expect(line()).toEqual([2, 12]);
    });

    it('carries on when a clicked trail has disappeared', async () => {
      await start([a, b]);
      await pointAt(a.stops[0].place);
      await fire('click');
      await setTrails(b);
      fixture.componentRef.setInput('turns', ['B']);
      await wait(5);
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

  it('flies even if the system asks for less motion', () => {
    expect(vi.mocked(MapLibreMap).mock.lastCall?.[0]).toMatchObject({ reduceMotion: false });
  });

  it('removes the map when destroyed', () => {
    fixture.destroy();
    expect(mapLibre.map.remove).toHaveBeenCalledOnce();
  });
});
