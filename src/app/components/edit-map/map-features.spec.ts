import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { trailColor } from '../../services/trail-colors';
import { toBounds, toDots, toLine } from './map-features';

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

describe('toLine', () => {
  const coordinates = (...places: Place[]) =>
    toLine(trail('A', ...places)).features[0].geometry.coordinates;
  /** Every curve between two places has 32 parts. */
  const atPlaces = (...places: Place[]) => coordinates(...places).filter((_, i) => i % 32 === 0);
  const longitudes = (...places: Place[]) => atPlaces(...places).map(([longitude]) => longitude);

  it('joins the places of a trail in order, in its colour', () => {
    const places = [place('Porto', -8.6, 41.1), place('Lisbon', -9.1, 38.7)];
    const { features } = toLine(trail('A', ...places));

    expect(features).toHaveLength(1);
    expect(atPlaces(...places)).toEqual([
      [-8.6, 41.1],
      [-9.1, 38.7],
    ]);
    expect(features[0].properties.color).toBe(trailColor('A'));
  });

  it('bends gently, and to the other side on the way back', () => {
    const [west, east] = [place('West', 0), place('East', 40)];
    const middle = (...places: Place[]) => coordinates(...places)[16];
    const [there, back] = [middle(west, east), middle(east, west)];

    expect(there[0]).toBeCloseTo(20);
    expect(back[0]).toBeCloseTo(20);
    // A tenth of the way of 40 degrees.
    expect(there[1]).toBeGreaterThan(3.5);
    expect(there[1]).toBeLessThan(4.5);
    expect(back[1]).toBeCloseTo(-there[1]);
  });

  it('crosses the Pacific in one smooth curve', () => {
    const line = coordinates(place('Tokyo', 140, 35), place('Los Angeles', -118, 34));
    const steps = line.slice(1).map(([longitude], i) => longitude - line[i][0]);
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps)).toBeLessThan(5);
  });

  it('is empty without a trail', () => {
    expect(toLine().features).toEqual([]);
  });

  it('crosses the Pacific the short way, in both directions', () => {
    expect(longitudes(place('Tokyo', 140), place('Los Angeles', -118))).toEqual([140, 242]);
    expect(longitudes(place('Los Angeles', -118), place('Tokyo', 140))).toEqual([-118, -220]);
  });

  it('comes back after crossing the Pacific, and leaves other lines alone', () => {
    expect(
      longitudes(place('Tokyo', 140), place('Los Angeles', -118), place('New York', -74)),
    ).toEqual([140, 242, 286]);
    expect(longitudes(place('London', 0), place('Delhi', 77), place('Tokyo', 140))).toEqual([
      0, 77, 140,
    ]);
  });

  it('never gives the map an editor ID', () => {
    const secret = trail('private-editor', place('Porto', 0));
    const data = JSON.stringify([toLine(secret), toDots([place('Porto', 0)], [secret], secret)]);
    expect(data).not.toContain('private-editor');
  });
});

describe('the size of a trail', () => {
  const sizeOf = (...places: Place[]) => {
    const lit = trail('A', ...places);
    const { gap, span } = toDots(places, [lit], lit).features[0].properties;
    // In degrees along the equator.
    return { gap: gap! * 360, span: span! * 360 };
  };

  it('knows the typical space between places, and how far the trail reaches', () => {
    const crowd = [0, 1, 2, 3].map((longitude) => place(`P${longitude}`, longitude));
    const { gap, span } = sizeOf(...crowd, place('Far', 90));
    expect(gap).toBeCloseTo(1);
    expect(span).toBeCloseTo(90);
  });

  it('is measured the short way across the Pacific', () => {
    const { gap, span } = sizeOf(place('Fiji', 178), place('Samoa', -172));
    expect(gap).toBeCloseTo(10);
    expect(span).toBeCloseTo(10);
  });

  it('is the same for the line, and only given to the lit trail', () => {
    const [porto, faro, kyoto] = [place('Porto', 0), place('Faro', 1), place('Kyoto', 90)];
    const lit = trail('A', porto, faro);
    const { gap, span } = toLine(lit).features[0].properties;
    const dots = toDots([porto, faro, kyoto], [lit, trail('B', kyoto)], lit).features;
    expect(dots.map(({ properties }) => [properties.gap, properties.span])).toEqual([
      [gap, span],
      [gap, span],
      [undefined, undefined],
    ]);
  });

  it('works for several places at the same spot, and for a single one', () => {
    expect(sizeOf(place('Church', 5), place('Tower', 5))).toEqual({ gap: 0, span: 0 });
    expect(sizeOf(place('Alone', 5))).toEqual({ gap: 360, span: 0 });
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
