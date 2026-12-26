import type { FeatureCollection } from 'geojson';
import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';

const SEA = '#070b1f';
const LAND = '#101632';
const GREEN = '#111836';
const ROAD = '#1a2248';
const BORDER = '#262d55';
const NAME = '#94875f';
const COAST = '#c9ab66';

/** From here on, the map shows names. Further out the sentences already say where a trail is. */
const NAMES_FROM_ZOOM = 2.5;
const HIDDEN = /^(highway_name|road_oneway|boundary_state|place_state|water_name|railway|aeroway)/;
/** The first layer with names of places. */
const FIRST_NAMES = 'place_other';

/** Turns the ready-made dark style into our own: midnight blue with thin gold coastlines. */
export function applyStyle(map: MapLibreMap): void {
  for (const { id, type } of map.getStyle().layers) {
    if (HIDDEN.test(id)) {
      map.setLayoutProperty(id, 'visibility', 'none');
    } else if (type === 'background') {
      map.setPaintProperty(id, 'background-color', LAND);
    } else if (type === 'fill') {
      map.setPaintProperty(id, 'fill-color', fillColor(id));
    } else if (type === 'line') {
      map.setPaintProperty(id, 'line-color', lineColor(id));
    } else if (type === 'symbol') {
      map.setPaintProperty(id, 'text-color', NAME);
      map.setPaintProperty(id, 'text-halo-color', LAND);
      map.setLayoutProperty(id, 'text-font', ['Noto Sans Italic']);
      map.setLayoutProperty(id, 'text-field', ['coalesce', ['get', 'name:en'], ['get', 'name']]);
      map.setLayerZoomRange(id, NAMES_FROM_ZOOM, 24);
    }
  }
  addCoast(map);
}

function fillColor(id: string): string {
  if (id === 'water') return SEA;
  return /wood|park/.test(id) ? GREEN : LAND;
}

function lineColor(id: string): string {
  if (id === 'waterway') return SEA;
  return id.startsWith('boundary') ? BORDER : ROAD;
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
