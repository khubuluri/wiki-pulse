import type { FeatureCollection, LineString, Point, Position } from 'geojson';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { trailColor } from '../../services/trail-colors';

/** How far a line bends to the side, as a part of its length. */
const BEND = 0.06;
const POINTS_PER_CURVE = 32;

/** Both in widths of the world, so that the map can tell how much space there is on the screen. */
interface Space {
  /** The space around a place, or the length of a line. */
  readonly gap: number;
  /** From one end of the whole trail to the other. */
  readonly span: number;
}

/** Only the places of the highlighted trail have a space. */
interface DotProperties extends Partial<Space> {
  readonly placeId: string;
  /** The colour of the trail that the place is part of, if any. */
  readonly color?: string;
  readonly highlighted: boolean;
  /** Steps back while another trail is highlighted. */
  readonly dimmed: boolean;
}

interface LineProperties extends Space {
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
  const gaps = highlighted ? spaces(highlighted) : new Map<string, number>();
  const span = highlighted && spanOf(pathOf(highlighted));

  return {
    type: 'FeatureCollection',
    features: places.map(({ id, longitude, latitude }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: {
        placeId: id,
        color: colors.get(id),
        highlighted: gaps.has(id),
        dimmed: highlighted !== undefined && !gaps.has(id),
        ...(gaps.has(id) && { gap: gaps.get(id), span }),
      },
    })),
  };
}

/** A curve from each place of a trail to the next in time order, or nothing without a trail. */
export function toLine(trail?: Trail): FeatureCollection<LineString, LineProperties> {
  if (!trail) return { type: 'FeatureCollection', features: [] };

  const path = pathOf(trail);
  const color = trailColor(trail.editor);
  const span = spanOf(path);
  return {
    type: 'FeatureCollection',
    features: path.slice(1).map((end, i) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [path[i], ...curve(path[i], end)] },
      properties: {
        color,
        // Each curve has its own strength, so that a long one stays clear next to a crowd.
        gap: distance(toWorld(path[i]), toWorld(end)),
        span,
      },
    })),
  };
}

/** Everything that shines when a trail is lit: its curves and its places. */
export function toLight(
  trail?: Trail,
): FeatureCollection<LineString | Point, LineProperties | DotProperties> {
  const places = trail ? trail.stops.map(({ place }) => place) : [];
  const dots = toDots(places, [], trail);
  return { type: 'FeatureCollection', features: [...toLine(trail).features, ...dots.features] };
}

/** The smallest area around a trail, as west, south, east and north. */
export function toBounds(trail: Trail): [number, number, number, number] {
  const path = pathOf(trail);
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
function pathOf({ stops }: Trail): Position[] {
  let previous = stops[0].place.longitude;
  return stops.map(({ place: { longitude, latitude } }) => {
    previous = longitude + 360 * Math.round((previous - longitude) / 360);
    return [previous, latitude];
  });
}

/** How close the map comes to the places of a trail: half of the hops are shorter than this. */
export function zoomForHops(trail: Trail, pixels: number, worldPixels: number): number {
  const points = pathOf(trail).map(toWorld);
  const hops = points.slice(1).map((point, i) => distance(points[i], point));
  const typical = hops.sort((a, b) => a - b)[Math.floor(hops.length / 2)];
  return Math.log2(pixels / (typical * worldPixels));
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

/** The space around each place of a trail, by place ID. */
function spaces(trail: Trail): Map<string, number> {
  const points = pathOf(trail).map(toWorld);
  const nearest = points.map((point, i) =>
    Math.min(1, ...points.filter((_, j) => j !== i).map((other) => distance(point, other))),
  );
  // Half of the places have a neighbour closer than this, and half do not.
  const typical = [...nearest].sort((a, b) => a - b)[Math.floor(nearest.length / 2)];
  // A crowd shares one size, and only places further away than usual get more.
  return new Map(trail.stops.map(({ place }, i) => [place.id, Math.max(typical, nearest[i])]));
}

function spanOf(path: readonly Position[]): number {
  const points = path.map(toWorld);
  return Math.max(0, ...points.flatMap((a) => points.map((b) => distance(a, b))));
}

function distance([x1, y1]: Position, [x2, y2]: Position): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

/** Where a place is on the flat map, which is one wide and one high. North is up. */
function toWorld([longitude, latitude]: Position): Position {
  const radians = (latitude * Math.PI) / 180;
  return [longitude / 360, Math.asinh(Math.tan(radians)) / (2 * Math.PI)];
}

function fromWorld([x, y]: Position): Position {
  return [x * 360, (Math.atan(Math.sinh(y * 2 * Math.PI)) * 180) / Math.PI];
}
