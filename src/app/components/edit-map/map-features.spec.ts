import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { trailColor } from '../../services/trail-colors';
import { toBounds, toDots, toLight, toLine, zoomForHops } from './map-features';

const place = (id: string, longitude: number, latitude = 0): Place => ({
  id,
  language: 'en',
  title: id,
  longitude,
  latitude,
});
const trail = (editor: string, ...places: Place[]): Trail => ({
  editor,
  stops: places.map((each) => ({ place: each, time: new Date('2026-12-23T10:00:00Z') })),
});

describe('toBounds', () => {
  it('fits all the places of a trail', () => {
    const places = [place('Lisbon', -9, 38), place('Oslo', 10, 59), place('Faro', -7, 37)];
    expect(toBounds(trail('A', ...places))).toEqual([-9, 37, 10, 59]);
  });

  it('spans the Pacific, not the rest of the world', () => {
    const places = [place('Tokyo', 140, 35), place('Los Angeles', -118, 34)];
    expect(toBounds(trail('A', ...places))).toEqual([140, 34, 242, 35]);
  });
});

describe('zoomForHops', () => {
  const zoom = (...longitudes: number[]) =>
    zoomForHops(trail('A', ...longitudes.map((at) => place(`${at}`, at))), 100, 500);

  it('gives the usual hop this many pixels', () => {
    // A tenth of the world is 50 pixels wide at zoom 0, and 100 at zoom 1.
    expect(zoom(0, 36)).toBeCloseTo(1);
    expect(zoom(0, 18)).toBeCloseTo(2);
    // One long hop does not count.
    expect(zoom(0, 18, 36, 160)).toBeCloseTo(2);
  });

  it('takes the short way over the Pacific', () => {
    expect(zoom(171, -171)).toBeCloseTo(2);
  });
});

describe('toLine', () => {
  const curves = (...places: Place[]) =>
    toLine(trail('A', ...places)).features.map(({ geometry }) => geometry.coordinates);
  /** Where each curve starts and ends. */
  const ends = (...places: Place[]) =>
    curves(...places).map((curve) => [curve[0][0], curve.at(-1)![0]]);

  it('joins the places of a trail in order, in its colour', () => {
    const places = [
      place('Porto', -8.6, 41.1),
      place('Lisbon', -9.1, 38.7),
      place('Faro', -7.9, 37),
    ];
    const [first, second] = curves(...places);

    expect(curves(...places)).toHaveLength(2);
    expect([first[0], first.at(-1)]).toEqual([
      [-8.6, 41.1],
      [-9.1, 38.7],
    ]);
    expect([second[0], second.at(-1)]).toEqual([
      [-9.1, 38.7],
      [-7.9, 37],
    ]);
    const colors = toLine(trail('A', ...places)).features.map(({ properties }) => properties.color);
    expect(colors).toEqual([trailColor('A'), trailColor('A')]);
  });

  it('bends gently, and to the other side on the way back', () => {
    const [west, east] = [place('West', 0), place('East', 40)];
    const middle = (...places: Place[]) => curves(...places)[0][16];
    const [there, back] = [middle(west, east), middle(east, west)];

    expect(there[0]).toBeCloseTo(20);
    expect(back[0]).toBeCloseTo(20);
    // About 6% of the 40 degrees between them.
    expect(there[1]).toBeGreaterThan(2);
    expect(there[1]).toBeLessThan(3);
    expect(back[1]).toBeCloseTo(-there[1]);
  });

  it('crosses the Pacific in one smooth curve', () => {
    const [line] = curves(place('Tokyo', 140, 35), place('Los Angeles', -118, 34));
    const steps = line.slice(1).map(([longitude], i) => longitude - line[i][0]);
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps)).toBeLessThan(5);
  });

  it('is empty without a trail', () => {
    expect(toLine().features).toEqual([]);
  });

  it('crosses the Pacific the short way, in both directions', () => {
    expect(ends(place('Tokyo', 140), place('Los Angeles', -118))).toEqual([[140, 242]]);
    expect(ends(place('Los Angeles', -118), place('Tokyo', 140))).toEqual([[-118, -220]]);
  });

  it('comes back after crossing the Pacific, and leaves other lines alone', () => {
    expect(ends(place('Tokyo', 140), place('Los Angeles', -118), place('New York', -74))).toEqual([
      [140, 242],
      [242, 286],
    ]);
    expect(ends(place('London', 0), place('Delhi', 77), place('Tokyo', 140))).toEqual([
      [0, 77],
      [77, 140],
    ]);
  });

  it('never gives the map an editor ID', () => {
    const secret = trail('private-editor', place('Porto', 0));
    const data = JSON.stringify([toLine(secret), toDots([place('Porto', 0)], [secret], secret)]);
    expect(data).not.toContain('private-editor');
  });
});

describe('the space around places and lines', () => {
  /** In whole degrees along the equator. */
  const degrees = ({ properties }: { properties: { gap?: number; span?: number } }) => ({
    gap: Math.round(properties.gap! * 360),
    span: Math.round(properties.span! * 360),
  });
  const ofDots = (...places: Place[]) => {
    const lit = trail('A', ...places);
    return toDots(places, [lit], lit).features.map(degrees);
  };
  const ofLines = (...places: Place[]) => toLine(trail('A', ...places)).features.map(degrees);

  it('is shared by a crowd, and larger for a place far away', () => {
    // The first two are closer together than usual, but look like the rest of the crowd.
    const crowd = [0, 1, 11, 21, 31].map((longitude) => place(`P${longitude}`, longitude));
    const dots = ofDots(...crowd, place('Far', 90));
    expect(dots.map(({ gap }) => gap)).toEqual([10, 10, 10, 10, 10, 59]);
    expect(dots.map(({ span }) => span)).toEqual(Array(6).fill(90));
  });

  it('is the length of each line, so that a long one stays clear next to short ones', () => {
    expect(ofLines(place('A', 0), place('B', 2), place('Far', 90))).toEqual([
      { gap: 2, span: 90 },
      { gap: 88, span: 90 },
    ]);
  });

  it('is measured the short way across the Pacific', () => {
    const places = [place('Fiji', 178), place('Samoa', -172)];
    expect(ofDots(...places)).toEqual(Array(2).fill({ gap: 10, span: 10 }));
    expect(ofLines(...places)).toEqual([{ gap: 10, span: 10 }]);
  });

  it('is only given to the lit trail', () => {
    const [porto, kyoto] = [place('Porto', 0), place('Kyoto', 90)];
    const lit = trail('A', porto);
    const [inside, outside] = toDots([porto, kyoto], [lit, trail('B', kyoto)], lit).features;
    expect(inside.properties).toHaveProperty('gap');
    expect(outside.properties).not.toHaveProperty('gap');
  });

  it('works for several places at the same spot, and for a single one', () => {
    const together = { gap: 0, span: 0 };
    expect(ofDots(place('Church', 5), place('Tower', 5))).toEqual([together, together]);
    expect(ofDots(place('Alone', 5))).toEqual([{ gap: 360, span: 0 }]);
  });
});

describe('toLight', () => {
  it('has the curves and the places of the lit trail, in its colour', () => {
    const { features } = toLight(trail('A', place('Porto', 0), place('Faro', 1), place('Lima', 2)));
    const types = features.map(({ geometry }) => geometry.type);
    expect(types).toEqual(['LineString', 'LineString', 'Point', 'Point', 'Point']);
    expect(new Set(features.map(({ properties }) => properties.color))).toEqual(
      new Set([trailColor('A')]),
    );
  });

  it('is empty without a trail', () => {
    expect(toLight().features).toEqual([]);
  });
});

describe('toDots', () => {
  it('gives places in a trail its colour, and the others none', () => {
    const porto = place('Porto', -8.6, 41.1);
    const kyoto = place('Kyoto', 135.8, 35);
    const dots = toDots([porto, kyoto], [trail('A', porto)]);

    expect(dots.features.map(({ geometry }) => geometry.coordinates)).toEqual([
      [-8.6, 41.1],
      [135.8, 35],
    ]);
    expect(dots.features.map(({ properties }) => properties.color)).toEqual([
      trailColor('A'),
      undefined,
    ]);
  });

  it('highlights one trail and dims everything else', () => {
    const [porto, kyoto, lima] = [place('Porto', 0), place('Kyoto', 1), place('Lima', 2)];
    const trails = [trail('A', porto), trail('B', kyoto)];
    const states = (highlighted?: Trail) =>
      toDots([porto, kyoto, lima], trails, highlighted).features.map(({ properties }) => [
        properties.highlighted,
        properties.dimmed,
      ]);

    expect(states()).toEqual(Array(3).fill([false, false]));
    expect(states(trails[0])).toEqual([
      [true, false],
      [false, true],
      [false, true],
    ]);
  });

  it('gives a shared place the colour of the highlighted trail', () => {
    const porto = place('Porto', 0);
    const [first, last] = [trail('A', porto), trail('B', porto)];
    const color = (highlighted?: Trail) =>
      toDots([porto], [first, last], highlighted).features[0].properties.color;

    expect(color()).toBe(trailColor('B'));
    expect(color(first)).toBe(trailColor('A'));
  });
});
