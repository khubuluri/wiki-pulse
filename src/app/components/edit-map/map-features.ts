import type { FeatureCollection, LineString, Point, Position } from 'geojson';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { trailColor } from '../../services/trail-colors';

interface DotProperties {
  readonly placeId: string;
  /** The colour of the trail that the place is part of, if any. */
  readonly color?: string;
  readonly highlighted: boolean;
  /** Steps back while another trail is highlighted. */
  readonly dimmed: boolean;
}

/** One dot per place, in the colour of its trail if it is part of one. */
export function toDots(
  places: readonly Place[],
  trails: readonly Trail[],
  highlighted?: Trail,
): FeatureCollection<Point, DotProperties> {
  // A place can be in several trails. The last one decides its colour, so the highlighted one goes last.
  const colors = new Map(
    [...trails, ...(highlighted ? [highlighted] : [])].flatMap(({ editor, stops }) =>
      stops.map(({ place }) => [place.id, trailColor(editor)] as const),
    ),
  );
  const highlightedIds = new Set(highlighted?.stops.map(({ place }) => place.id));

  return {
    type: 'FeatureCollection',
    features: places.map(({ id, longitude, latitude }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: {
        placeId: id,
        color: colors.get(id),
        highlighted: highlightedIds.has(id),
        dimmed: highlighted !== undefined && !highlightedIds.has(id),
      },
    })),
  };
}

/** A line through the places of a trail in time order, or nothing without a trail. */
export function toLine(trail?: Trail): FeatureCollection<LineString, { color: string }> {
  if (!trail) return { type: 'FeatureCollection', features: [] };

  const coordinates = shortestPath(trail.stops.map(({ place }) => place));
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates },
        properties: { color: trailColor(trail.editor) },
      },
    ],
  };
}

/** The smallest area around a trail, as west, south, east and north. */
export function toBounds({ stops }: Trail): [number, number, number, number] {
  const path = shortestPath(stops.map(({ place }) => place));
  const longitudes = path.map(([longitude]) => longitude);
  const latitudes = path.map(([, latitude]) => latitude);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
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
