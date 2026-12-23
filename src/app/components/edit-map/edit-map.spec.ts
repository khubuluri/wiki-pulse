import { ComponentFixture, TestBed } from '@angular/core/testing';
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

    it('makes the line longer when its trail grows, and removes it with the trail', async () => {
      await pointAt(porto);
      await setTrails(trail('A', porto, lisbon, faro));
      expect(line()).toEqual([1, 2, 3]);

      await setTrails(trail('B', faro, sagres));
      expect(line()).toBeUndefined();
    });
  });

  it('removes the map when destroyed', () => {
    fixture.destroy();
    expect(mapLibre.map.remove).toHaveBeenCalledOnce();
  });
});
