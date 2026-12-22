import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Place } from '../../models/place';
import { EditMap } from './edit-map';

// MapLibre needs WebGL, which the test environment does not have.
const mapLibre = vi.hoisted(() => {
  const source = { setData: vi.fn() };
  const map = {
    on: vi.fn(),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    getSource: vi.fn(() => source),
    remove: vi.fn(),
  };
  return { source, map };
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
    await fixture.whenStable();
  });

  const finishLoading = async () => {
    const [, onLoad] = mapLibre.map.on.mock.calls.find(([event]) => event === 'load')!;
    onLoad();
    await fixture.whenStable();
  };
  const dots = () => mapLibre.source.setData.mock.lastCall?.[0].features;

  it('draws places found before the map finished loading', async () => {
    expect(mapLibre.source.setData).not.toHaveBeenCalled();
    await finishLoading();

    expect(dots()).toEqual([
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [44.8, 41.7] },
        properties: { id: 'Q994' },
      },
    ]);
  });

  it('draws new places as they are found', async () => {
    await finishLoading();
    fixture.componentRef.setInput('places', [
      tbilisi,
      { ...tbilisi, id: 'Q25475', title: 'Batumi' },
    ]);
    await fixture.whenStable();

    expect(dots()).toHaveLength(2);
  });

  it('removes the map when destroyed', () => {
    fixture.destroy();
    expect(mapLibre.map.remove).toHaveBeenCalledOnce();
  });
});
