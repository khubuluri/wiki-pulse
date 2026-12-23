import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { trailColor } from '../../services/trail-colors';
import { toDots, toLines } from './map-features';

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

describe('toLines', () => {
  const longitudes = (...places: Place[]) =>
    toLines([trail('A', ...places)]).features[0].geometry.coordinates.map(
      ([longitude]) => longitude,
    );

  it('joins the places of each trail in order, in the colour of the trail', () => {
    const lines = toLines([
      trail('A', place('Porto', -8.6, 41.1), place('Lisbon', -9.1, 38.7), place('Faro', -7.9, 37)),
      trail('B', place('Kyoto', 135.8, 35), place('Osaka', 135.5, 34.7)),
    ]);

    expect(lines.features.map(({ geometry }) => geometry.coordinates)).toEqual([
      [
        [-8.6, 41.1],
        [-9.1, 38.7],
        [-7.9, 37],
      ],
      [
        [135.8, 35],
        [135.5, 34.7],
      ],
    ]);
    expect(lines.features.map(({ properties }) => properties.color)).toEqual([
      trailColor('A'),
      trailColor('B'),
    ]);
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
    const trails = [trail('private-editor', place('Porto', 0))];
    const data = JSON.stringify([toLines(trails), toDots([place('Porto', 0)], trails)]);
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
});
