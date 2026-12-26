import type { AddLayerObject, Map as MapLibreMap } from 'maplibre-gl';
import { applyStyle } from './map-style';

describe('applyStyle', () => {
  const layers = [
    { id: 'background', type: 'background' },
    { id: 'water', type: 'fill' },
    { id: 'landcover_wood', type: 'fill' },
    { id: 'waterway', type: 'line' },
    { id: 'highway_minor', type: 'line' },
    { id: 'railway', type: 'line' },
    { id: 'boundary_state', type: 'line' },
    { id: 'boundary_country_z0-4', type: 'line' },
    { id: 'place_other', type: 'symbol' },
    { id: 'place_country_major', type: 'symbol' },
    { id: 'highway_name_other', type: 'symbol' },
  ];
  const map = {
    getStyle: () => ({ layers }),
    setPaintProperty: vi.fn(),
    setLayoutProperty: vi.fn(),
    setLayerZoomRange: vi.fn(),
    addSource: vi.fn(),
    addLayer: vi.fn((layer: AddLayerObject, before?: string) => [layer, before]),
  };
  const colorOf = (id: string) =>
    map.setPaintProperty.mock.calls.find(
      ([layer, name]) => layer === id && /^(background|fill|line|text)-color$/.test(name),
    )?.[2];
  const hidden = () =>
    map.setLayoutProperty.mock.calls
      .filter(([, name, value]) => name === 'visibility' && value === 'none')
      .map(([id]) => id);

  beforeEach(() => {
    vi.clearAllMocks();
    applyStyle(map as unknown as MapLibreMap);
  });

  it('hides what distracts from the trails, and gives everything else our colours', () => {
    expect(hidden()).toEqual(['railway', 'boundary_state', 'highway_name_other']);
    for (const { id } of layers.filter(({ id }) => !hidden().includes(id))) {
      expect(colorOf(id), id).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('gives rivers the colour of the sea, and land another one', () => {
    expect(colorOf('waterway')).toBe(colorOf('water'));
    expect(colorOf('background')).not.toBe(colorOf('water'));
  });

  it('shows names in English, and none on the view of the world', () => {
    for (const id of ['place_other', 'place_country_major']) {
      expect(map.setLayoutProperty).toHaveBeenCalledWith(id, 'text-field', [
        'coalesce',
        ['get', 'name:en'],
        ['get', 'name'],
      ]);
      expect(map.setLayerZoomRange).toHaveBeenCalledWith(id, 2.5, 24);
    }
  });

  it('draws the coast below the names, so that they stay readable', () => {
    const added = map.addLayer.mock.calls.map(([{ id }, before]) => [id, before]);
    expect(added).toEqual([
      ['coast', 'place_other'],
      ['seam', 'place_other'],
    ]);
  });
});
