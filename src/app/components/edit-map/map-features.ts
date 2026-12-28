import type { FeatureCollection, LineString, Point, Position } from 'geojson';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { trailColor } from '../../services/trail-colors';

/** How far a line bends to the side, as a part of its length. */
const BEND = 0.1;
const POINTS_PER_CURVE = 32;

/** Both in widths of the world, so that the map can tell how much space a trail has on the screen. */
interface TrailSize {
  /** The typical space between its places. */
  readonly gap: number;
  /** From one end of the trail to the other. */
  readonly span: number;
}

/** Only the places of the highlighted trail have its size. */
interface DotProperties extends Partial<TrailSize> {
  readonly placeId: string;
  /** The colour of the trail that the place is part of, if any. */
  readonly color?: string;
  readonly highlighted: boolean;
  /** Steps back while another trail is highlighted. */
  readonly dimmed: boolean;
}

interface LineProperties extends TrailSize {
  readonly color: string;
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
  const size = highlighted && sizeOf(highlighted);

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
        ...(highlightedIds.has(id) && size),
      },
    })),
  };
}

/** Curves through the places of a trail in time order, or nothing without a trail. */
export function toLine(trail?: Trail): FeatureCollection<LineString, LineProperties> {
  if (!trail) return { type: 'FeatureCollection', features: [] };

  const path = shortestPath(trail.stops.map(({ place }) => place));
  const coordinates = path.flatMap((end, i) => (i === 0 ? [end] : curve(path[i - 1], end)));
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates },
        properties: { color: trailColor(trail.editor), ...sizeOf(trail) },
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

/** Always bends to the same side of the direction of travel, so there and back are two lines. */
function curve(start: Position, end: Position): Position[] {
  const [x1, y1] = toWorld(start);
  const [x2, y2] = toWorld(end);
  // The curve only goes half as far out as the point that it bends towards.
  const x = (x1 + x2) / 2 - (y2 - y1) * BEND * 2;
  const y = (y1 + y2) / 2 + (x2 - x1) * BEND * 2;
  const points = Array.from({ length: POINTS_PER_CURVE - 1 }, (_, i) => {
    const t = (i + 1) / POINTS_PER_CURVE;
    const mix = (a: number, b: number, c: number) =>
      (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t ** 2 * c;
    return fromWorld([mix(x1, x, x2), mix(y1, y, y2)]);
  });
  return [...points, end];
}

function sizeOf({ stops }: Trail): TrailSize {
  const points = shortestPath(stops.map(({ place }) => place)).map(toWorld);
  const distances = points.map(([x, y], i) =>
    points.filter((_, j) => j !== i).map((other) => Math.hypot(other[0] - x, other[1] - y)),
  );
  const nearest = distances.map((each) => Math.min(1, ...each)).sort((a, b) => a - b);
  // Half of the places have a neighbour closer than this, and half do not.
  return { gap: nearest[Math.floor(nearest.length / 2)], span: Math.max(0, ...distances.flat()) };
}

/** Where a place is on the flat map, which is one wide and one high. North is up. */
function toWorld([longitude, latitude]: Position): Position {
  const radians = (latitude * Math.PI) / 180;
  return [longitude / 360, Math.asinh(Math.tan(radians)) / (2 * Math.PI)];
}

function fromWorld([x, y]: Position): Position {
  return [x * 360, (Math.atan(Math.sinh(y * 2 * Math.PI)) * 180) / Math.PI];
}
