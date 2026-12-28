import type { FeatureCollection } from 'geojson';
import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';

type Layer = Pick<LayerSpecification, 'id' | 'minzoom' | 'maxzoom'>;

const SEA = '#070b1f';
const LAND = '#101632';
const GREEN = '#111836';
const BUILDING = '#161d42';
const ROAD = '#212b5a';
const BORDER = '#2c3462';
const NAME = '#94875f';
const COAST = '#c9ab66';

/** From here on, the map shows names. Further out the sentences already say where a trail is. */
const NAMES_FROM_ZOOM = 2.5;
/** Free space around each name, in pixels. More space means fewer names. */
const SPACE_AROUND_NAMES = 12;
const STREET_NAMES = 'highway_name_other';
const STREET_NAMES_FROM_ZOOM = 14;
const HIDDEN =
  /^(highway_name_motorway|highway_path|road_|boundary_state|place_state|water_name|railway|aeroway)|_casing$/;
/** The first layer with names of places. */
const FIRST_NAMES = 'place_other';

/** From which zoom each kind of road is shown, and how wide it is there and at street level. */
const ROADS: readonly { id: RegExp; from: number; width: number; atStreet: number }[] = [
  { id: /^highway_motorway/, from: 5, width: 0.6, atStreet: 5 },
  { id: /^highway_major/, from: 7, width: 0.4, atStreet: 4 },
  { id: /^highway_minor/, from: 11, width: 0.4, atStreet: 2.5 },
];
/** Borders at sea look like mistakes around islands. The last rule leaves out one-sided claims. */
const BORDERS_ON_LAND: ExpressionSpecification = [
  'all',
  ['==', ['get', 'admin_level'], 2],
  ['!=', ['get', 'maritime'], 1],
  ['!', ['has', 'claimed_by']],
];
const STREET_ZOOM = 16;
const MAX_ZOOM = 24;

/** Turns the ready-made dark style into our own: midnight blue with thin gold coastlines. */
export function applyStyle(map: MapLibreMap): void {
  for (const layer of map.getStyle().layers) {
    const { id, type } = layer;
    if (HIDDEN.test(id)) {
      map.setLayoutProperty(id, 'visibility', 'none');
    } else if (type === 'background') {
      map.setPaintProperty(id, 'background-color', LAND);
    } else if (type === 'fill') {
      map.setPaintProperty(id, 'fill-color', fillColor(id));
      map.setPaintProperty(id, 'fill-outline-color', fillColor(id));
      // The style asks for a pattern of trees that it does not have.
      map.setPaintProperty(id, 'fill-pattern', undefined);
    } else if (type === 'line') {
      styleLine(map, layer);
    } else if (type === 'symbol') {
      styleNames(map, layer);
    }
  }
  addCoast(map);
}

function fillColor(id: string): string {
  if (id === 'water') return SEA;
  if (id === 'building') return BUILDING;
  return /wood|park/.test(id) ? GREEN : LAND;
}

function styleLine(map: MapLibreMap, { id, minzoom = 0, maxzoom = MAX_ZOOM }: Layer): void {
  const road = ROADS.find((each) => each.id.test(id));
  if (road) {
    map.setPaintProperty(id, 'line-color', ROAD);
    map.setPaintProperty(id, 'line-width', [
      'interpolate',
      ['exponential', 1.5],
      ['zoom'],
      road.from,
      road.width,
      STREET_ZOOM,
      road.atStreet,
    ]);
    map.setLayerZoomRange(id, Math.max(minzoom, road.from), Math.max(maxzoom, road.from));
  } else if (id.startsWith('boundary')) {
    map.setPaintProperty(id, 'line-color', BORDER);
    map.setPaintProperty(id, 'line-width', 0.8);
    map.setFilter(id, BORDERS_ON_LAND);
  } else {
    map.setPaintProperty(id, 'line-color', SEA);
  }
}

function styleNames(map: MapLibreMap, { id, minzoom = 0, maxzoom = MAX_ZOOM }: Layer): void {
  // Countries are written wide and in capitals, as in old atlases.
  const isCountry = id.startsWith('place_country');
  map.setPaintProperty(id, 'text-color', NAME);
  map.setPaintProperty(id, 'text-halo-color', LAND);
  map.setLayoutProperty(id, 'text-font', ['Noto Sans Italic']);
  map.setLayoutProperty(id, 'text-field', ['coalesce', ['get', 'name:en'], ['get', 'name']]);
  map.setLayoutProperty(id, 'text-transform', isCountry ? 'uppercase' : 'none');
  map.setLayoutProperty(id, 'text-letter-spacing', isCountry ? 0.25 : 0.03);
  map.setLayoutProperty(id, 'text-size', id === 'place_city_large' ? 13 : 11);
  map.setLayoutProperty(id, 'text-padding', SPACE_AROUND_NAMES);
  // The style asks for a dot beside each town that it does not have. Ours are the only dots.
  map.setLayoutProperty(id, 'icon-image', '');
  const from = id === STREET_NAMES ? STREET_NAMES_FROM_ZOOM : NAMES_FROM_ZOOM;
  map.setLayerZoomRange(id, Math.max(minzoom, from), maxzoom);
}

function addCoast(map: MapLibreMap): void {
  const isOcean: ExpressionSpecification = ['==', ['get', 'class'], 'ocean'];
  map.addLayer(
    {
      id: 'coast',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'water',
      filter: isOcean,
      paint: { 'line-color': COAST, 'line-width': 0.8, 'line-opacity': 0.32 },
    },
    FIRST_NAMES,
  );

  // The sea ends at 180 degrees, so it gets a coastline there too. This covers it up.
  map.addSource('seam', { type: 'geojson', data: seam });
  map.addLayer(
    { id: 'seam', type: 'line', source: 'seam', paint: { 'line-color': SEA, 'line-width': 12 } },
    FIRST_NAMES,
  );
}

const seam: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [180, -18],
          [180, -77],
        ],
      },
    },
  ],
};
