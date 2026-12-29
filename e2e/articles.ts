import { FakeArticle, FakeEdit, minutesBeforeStart } from './fake-wikipedia';

type Row = readonly [id: string, title: string, latitude: number, longitude: number];

const places = (kind: string, country: string, rows: readonly Row[]): readonly FakeArticle[] =>
  rows.map(([id, title, ...at]) => ({ id, title, at, kind, country }));

/** One person edits these articles, one after another. */
export const byOne = (
  user: string,
  articles: readonly FakeArticle[],
  minutesAgo: readonly number[],
): FakeEdit[] =>
  articles.map((article, i) => ({ article, user, time: minutesBeforeStart(minutesAgo[i]) }));

// Invented articles. Only the countries and the kinds of places are real.

export const LIGHTHOUSES = places('Q39715', 'PT', [
  ['Q9000001', 'North Point Light', 41.2, -8.7],
  ['Q9000002', 'Old Harbour Light', 39.4, -9.4],
  ['Q9000003', 'Cliff Light', 38.8, -9.5],
  ['Q9000004', 'South Cape Light', 37, -8.9],
]);
/** Three of these are in a trail when the page opens. */
export const CASTLES = places('Q23413', 'IE', [
  ['Q9000011', 'Castle Green', 53.3, -6.3],
  ['Q9000012', 'Castle Grey', 52.7, -8.6],
  ['Q9000013', 'Castle Blue', 54, -8.5],
  ['Q9000014', 'Castle Red', 52.3, -7.1],
  ['Q9000015', 'Castle White', 51.9, -8.5],
]);
const bridge = (id: string, ...at: [latitude: number, longitude: number]) =>
  ({ id, at, kind: 'Q12280', country: 'NO' }) as const;
/** With something to read: in English, only in German, and with an English version. */
export const BRIDGES: readonly FakeArticle[] = [
  {
    ...bridge('Q9000021', 60.4, 5.3),
    title: 'Long Bridge',
    description: 'bridge in Norway',
    text: 'Long Bridge is an invented bridge.',
    photo: 'Long bridge.jpg',
  },
  {
    ...bridge('Q9000022', 63.4, 10.4),
    title: 'Hohe Brücke',
    description: 'road bridge in Trondheim',
    language: 'de',
    text: 'Die Hohe Brücke ist eine erfundene Brücke.',
  },
  {
    ...bridge('Q9000023', 59.9, 10.7),
    title: 'Alte Brücke',
    language: 'de',
    text: 'Die Alte Brücke ist eine erfundene Brücke.',
    english: { title: 'Old Bridge', text: 'Old Bridge is another invented bridge.' },
  },
];
export const TUNNELS = places('Q44377', 'JP', [
  ['Q9000031', 'East Tunnel', 35.7, 139.7],
  ['Q9000032', 'West Tunnel', 34.7, 135.5],
  ['Q9000033', 'North Tunnel', 41.2, 140.2],
]);
/** Far away from the trails. */
export const MUSEUM: FakeArticle = {
  id: 'Q9000051',
  title: 'Lonely Museum',
  at: [-26.2, 28],
  kind: 'Q33506',
  country: 'ZA',
  text: 'Lonely Museum is an invented museum.',
};
/** Has the address of an office, but not in Wikidata. */
export const COMPANY: FakeArticle = {
  id: 'Q9000041',
  title: 'Example Company',
  at: [48.9, 2.3],
  isMissingInWikidata: true,
};
export const PERSON: FakeArticle = { id: 'Q9000042', title: 'Jane Example' };

/** Four trails. With fewer, the app would say that this is a quiet hour. */
export const TRAILS: readonly FakeEdit[] = [
  ...byOne('SecretName1', LIGHTHOUSES, [16, 12, 9, 5]),
  ...byOne('SecretName2', CASTLES.slice(0, 3), [8, 6, 2]),
  ...byOne('SecretName3', BRIDGES, [14, 10, 4]),
  ...byOne('SecretName4', TUNNELS, [11, 7, 3]),
];
