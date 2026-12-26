import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Map as MapLibreMap } from 'maplibre-gl';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { EditMap } from './edit-map';

// MapLibre needs WebGL, which the test environment does not have.
const mapLibre = vi.hoisted(() => {
  const sources = { dots: { setData: vi.fn() }, line: { setData: vi.fn() } };
  const canvas = { style: { cursor: '' } };
  const map = {
    on: vi.fn(),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    getSource: vi.fn((id: 'dots' | 'line') => sources[id]),
    queryRenderedFeatures: vi.fn((): unknown[] => []),
    getCanvas: () => canvas,
    getContainer: () => ({ clientWidth: 1000, clientHeight: 1000 }),
    // One degree is ten pixels, with longitude 0 and latitude 0 in the top left corner.
    project: ([longitude, latitude]: number[]) => ({ x: longitude * 10, y: latitude * 10 }),
    fitBounds: vi.fn(),
    flyTo: vi.fn(),
    remove: vi.fn(),
  };
  return { sources, map, canvas };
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

  beforeEach(async () => {
    vi.clearAllMocks();
    fixture = TestBed.createComponent(EditMap);
    fixture.componentRef.setInput('places', [tbilisi]);
    fixture.componentRef.setInput('trails', []);
    await fixture.whenStable();
  });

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

  it('draws places found before the map finished loading', async () => {
    expect(mapLibre.sources.dots.setData).not.toHaveBeenCalled();
    await finishLoading();

    expect(drawn('dots')).toHaveLength(1);
    expect(drawn('dots')[0].geometry).toEqual({ type: 'Point', coordinates: [44.8, 41.7] });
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

  describe('highlighting', () => {
    const at = (id: string, longitude: number) => ({ ...tbilisi, id, longitude });
    const [porto, lisbon, faro, sagres] = [at('P', 1), at('L', 2), at('F', 3), at('S', 4)];
    const trail = (editor: string, ...places: Place[]) => ({
      editor,
      stops: places.map((place) => ({ place, time: new Date() })),
    });
    const setTrails = async (...trails: Trail[]) => {
      fixture.componentRef.setInput('trails', trails);
      await fixture.whenStable();
    };
    const line = () =>
      drawn('line')[0]?.geometry.coordinates.map(([longitude]: number[]) => longitude);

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
      expect(drawn('line')).toHaveLength(1);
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
        [{ center: [0, 20], zoom: 1, duration: 3000 }],
      ]);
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
    const line = () =>
      drawn('line')[0]?.geometry.coordinates.map(([longitude]: number[]) => longitude);
    const start = async (trails: Trail[], autoHighlight = true) => {
      fixture.componentRef.setInput('trails', trails);
      fixture.componentRef.setInput('autoHighlight', autoHighlight);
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
      fixture.componentRef.setInput('trails', [b]);
      await wait(5);
      expect(line()).toEqual([2, 12]);
    });

    it('never moves the map', async () => {
      await start([a, b]);
      await wait(10);
      expect(mapLibre.map.fitBounds).not.toHaveBeenCalled();
      expect(mapLibre.map.flyTo).not.toHaveBeenCalled();
    });

    it('skips trails that are too small or off the screen', async () => {
      await start([trail('small', 1, 3), trail('outside', -50, -20), a]);
      expect(line()).toEqual([1, 11]);
      await wait(5);
      expect(line()).toEqual([1, 11]);
    });

    it('does nothing until it is switched on, or without trails', async () => {
      await start([a], false);
      expect(line()).toBeUndefined();

      fixture.componentRef.setInput('autoHighlight', true);
      await wait(5);
      expect(line()).toEqual([1, 11]);

      fixture.componentRef.setInput('trails', []);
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
