import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Place } from '../../models/place';
import { EditMap } from './edit-map';

// MapLibre needs WebGL, which the test environment does not have.
const mapLibre = vi.hoisted(() => {
  const sources = { dots: { setData: vi.fn() }, lines: { setData: vi.fn() } };
  const map = {
    on: vi.fn(),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    getSource: vi.fn((id: 'dots' | 'lines') => sources[id]),
    remove: vi.fn(),
  };
  return { sources, map };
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
    const [, onLoad] = mapLibre.map.on.mock.calls.find(([event]) => event === 'load')!;
    onLoad();
    await fixture.whenStable();
  };
  const drawn = (source: 'dots' | 'lines') =>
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

  it('makes a line longer when its trail grows', async () => {
    const stop = (longitude: number) => ({ place: { ...tbilisi, longitude }, time: new Date() });
    await finishLoading();
    expect(drawn('lines')).toEqual([]);

    const stops = [stop(1), stop(2), stop(3)];
    fixture.componentRef.setInput('trails', [{ editor: 'A', stops }]);
    await fixture.whenStable();
    expect(drawn('lines')[0].geometry.coordinates).toHaveLength(3);

    fixture.componentRef.setInput('trails', [{ editor: 'A', stops: [...stops, stop(4)] }]);
    await fixture.whenStable();
    expect(drawn('lines')).toHaveLength(1);
    expect(drawn('lines')[0].geometry.coordinates).toHaveLength(4);
  });

  it('removes the map when destroyed', () => {
    fixture.destroy();
    expect(mapLibre.map.remove).toHaveBeenCalledOnce();
  });
});
