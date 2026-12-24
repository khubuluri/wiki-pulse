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
  const longitudes = (...places: Place[]) =>
    toLine(trail('A', ...places)).features[0].geometry.coordinates.map(([longitude]) => longitude);

  it('joins the places of a trail in order, in its colour', () => {
    const { features } = toLine(
      trail('A', place('Porto', -8.6, 41.1), place('Lisbon', -9.1, 38.7)),
    );

    expect(features).toHaveLength(1);
    expect(features[0].geometry.coordinates).toEqual([
      [-8.6, 41.1],
      [-9.1, 38.7],
    ]);
    expect(features[0].properties.color).toBe(trailColor('A'));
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
