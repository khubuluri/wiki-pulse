import type { AddLayerObject, Map as MapLibreMap } from 'maplibre-gl';
import { applyStyle } from './map-style';

describe('applyStyle', () => {
  const layers = [
    { id: 'background', type: 'background' },
    { id: 'water', type: 'fill' },
    { id: 'landcover_wood', type: 'fill', minzoom: 10 },
    { id: 'building', type: 'fill', minzoom: 12 },
    { id: 'waterway', type: 'line' },
    { id: 'highway_path', type: 'line' },
    { id: 'highway_minor', type: 'line', minzoom: 8 },
    { id: 'highway_major_casing', type: 'line', minzoom: 11 },
    { id: 'highway_major_inner', type: 'line', minzoom: 11 },
    { id: 'highway_major_subtle', type: 'line', minzoom: 6, maxzoom: 11 },
    { id: 'highway_motorway_subtle', type: 'line', maxzoom: 6 },
    { id: 'railway', type: 'line' },
    { id: 'highway_name_other', type: 'symbol' },
    { id: 'highway_name_motorway', type: 'symbol' },
    { id: 'boundary_state', type: 'line' },
    { id: 'boundary_country_z0-4', type: 'line', maxzoom: 5 },
    { id: 'place_other', type: 'symbol', maxzoom: 14 },
    { id: 'place_country_major', type: 'symbol', maxzoom: 6 },
  ];
  const map = {
    getStyle: () => ({ layers }),
    setPaintProperty: vi.fn(),
    setLayoutProperty: vi.fn(),
    setLayerZoomRange: vi.fn(),
    setFilter: vi.fn(),
    addSource: vi.fn(),
    addLayer: vi.fn((layer: AddLayerObject, before?: string) => [layer, before]),
  };
  const colorOf = (id: string) =>
    map.setPaintProperty.mock.calls.find(
      ([layer, name]) => layer === id && /^(background|fill|line|text)-color$/.test(name),
    )?.[2];
  const layout = (id: string, property: string) =>
    map.setLayoutProperty.mock.calls.find(
      ([layer, name]) => layer === id && name === property,
    )?.[2];
  const zoomRange = (id: string) =>
    map.setLayerZoomRange.mock.calls.find(([layer]) => layer === id)?.slice(1);
  const hidden = () =>
    layers.map(({ id }) => id).filter((id) => layout(id, 'visibility') === 'none');

  beforeEach(() => {
    vi.clearAllMocks();
    applyStyle(map as unknown as MapLibreMap);
  });

  it('hides what distracts from the trails, and gives everything else our colours', () => {
    expect(hidden()).toEqual([
      'highway_path',
      'highway_major_casing',
      'railway',
      'highway_name_motorway',
      'boundary_state',
    ]);
    for (const { id } of layers.filter(({ id }) => !hidden().includes(id))) {
      expect(colorOf(id), id).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('gives rivers the colour of the sea, and land another one', () => {
    expect(colorOf('waterway')).toBe(colorOf('water'));
    expect(colorOf('background')).not.toBe(colorOf('water'));
  });

  it('shows larger roads earlier than small ones, without gaps or overlaps', () => {
    expect(zoomRange('highway_motorway_subtle')).toEqual([5, 6]);
    expect(zoomRange('highway_major_subtle')).toEqual([7, 11]);
    expect(zoomRange('highway_major_inner')).toEqual([11, 24]);
    expect(zoomRange('highway_minor')).toEqual([11, 24]);
  });

  it('draws only borders on land, and no one-sided claims', () => {
    const [[id, filter], ...others] = map.setFilter.mock.calls;
    expect(others).toEqual([]);
    expect(id).toBe('boundary_country_z0-4');
    expect(filter).toContainEqual(['!=', ['get', 'maritime'], 1]);
    expect(filter).toContainEqual(['!', ['has', 'claimed_by']]);
  });

  it('shows names in English, and none on the view of the world', () => {
    for (const id of ['place_other', 'place_country_major', 'highway_name_other']) {
      expect(layout(id, 'text-field')).toEqual(['coalesce', ['get', 'name:en'], ['get', 'name']]);
    }
    expect(zoomRange('place_country_major')).toEqual([2.5, 6]);
    expect(zoomRange('place_other')).toEqual([2.5, 14]);
    expect(zoomRange('highway_name_other')).toEqual([14, 24]);
  });

  it('writes only countries in capitals', () => {
    expect(layout('place_country_major', 'text-transform')).toBe('uppercase');
    expect(layout('place_other', 'text-transform')).toBe('none');
  });

  it('asks for no pictures, because the style does not have them', () => {
    expect(layout('place_other', 'icon-image')).toBe('');
    expect(map.setPaintProperty).toHaveBeenCalledWith('landcover_wood', 'fill-pattern', undefined);
  });

  it('draws the coast below the names, so that they stay readable', () => {
    const added = map.addLayer.mock.calls.map(([{ id }, before]) => [id, before]);
    expect(added).toEqual([
      ['coast', 'place_other'],
      ['seam', 'place_other'],
    ]);
  });
});
