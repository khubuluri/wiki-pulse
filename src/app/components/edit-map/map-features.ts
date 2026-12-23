import type { FeatureCollection, LineString, Point, Position } from 'geojson';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { trailColor } from '../../services/trail-colors';

/** One dot per place, in the colour of its trail if it is part of one. */
export function toDots(
  places: readonly Place[],
  trails: readonly Trail[],
): FeatureCollection<Point, { color?: string }> {
  const colors = new Map(
    trails.flatMap(({ editor, stops }) =>
      stops.map(({ place }) => [place.id, trailColor(editor)] as const),
    ),
  );

  return {
    type: 'FeatureCollection',
    features: places.map(({ id, longitude, latitude }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: { color: colors.get(id) },
    })),
  };
}

/** One line per trail, through its places in time order. */
export function toLines(
  trails: readonly Trail[],
): FeatureCollection<LineString, { color: string }> {
  return {
    type: 'FeatureCollection',
    features: trails.map(({ editor, stops }) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: shortestPath(stops.map(({ place }) => place)) },
      properties: { color: trailColor(editor) },
    })),
  };
}

/**
 * Goes the short way round between places. From Tokyo (140) to Los Angeles (-118) that means
 * continuing east to 242, which the map draws across the Pacific, instead of back over Asia.
 */
function shortestPath(places: readonly Place[]): Position[] {
  let previous = places[0].longitude;
  return places.map(({ longitude, latitude }) => {
    previous = longitude + 360 * Math.round((previous - longitude) / 360);
    return [previous, latitude];
  });
}
