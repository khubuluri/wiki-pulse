import { KINDS } from '../models/kind';
import { FactsResponse, factsQuery, toFacts } from './wikidata-query';

const link = (id: string) => ({ value: `http://www.wikidata.org/entity/${id}` });
const kindRow = (item: string, one: string) => ({
  item: link(item),
  kind: link(KINDS.find((kind) => kind.one === one)!.id),
});
const countryRow = (item: string, code: string) => ({ item: link(item), country: { value: code } });
const partRow = (item: string, code: string, name: string, within?: string) => ({
  item: link(item),
  part: { value: code },
  name: { value: name },
  ...(within && { within: { value: within } }),
});
const response = (...bindings: FactsResponse['results']['bindings']) => ({ results: { bindings } });

describe('factsQuery', () => {
  it('asks about these places and every kind we have a word for', () => {
    const query = factsQuery(['Q994', 'Q25475']);
    // Once in each of the three questions. Naming the places only once made it several times slower.
    expect(query.split('VALUES ?item { wd:Q994 wd:Q25475 }')).toHaveLength(4);
    const ids = KINDS.flatMap(({ id, also = [] }) => [id, ...also]);
    for (const id of ids) expect(query).toContain(`wd:${id} `);
  });

  it('has no semicolon, because Angular does not encode it and Wikidata then refuses the question', () => {
    expect(factsQuery(['Q994'])).not.toContain(';');
  });
});

describe('toFacts', () => {
  const describePlace = (facts: ReturnType<typeof toFacts>[number]) => {
    const [id, { kinds, countries }] = facts;
    return [id, kinds.map(({ one }) => one), countries];
  };

  it('puts the kind that says most first, whatever order they arrive in', () => {
    const answer = response(
      kindRow('Q241', 'island'),
      countryRow('Q241', 'CU'),
      kindRow('Q1', 'building'),
      kindRow('Q241', 'country'),
      kindRow('Q1', 'church'),
      countryRow('Q1', 'FI'),
    );
    expect(toFacts(answer, ['Q1', 'Q241']).map(describePlace)).toEqual([
      ['Q1', ['church', 'building'], ['FI']],
      ['Q241', ['country', 'island'], ['CU']],
    ]);
  });

  it('recognises a kind by any of its IDs, and lists it once', () => {
    const canton = KINDS.find(({ one }) => one === 'canton')!;
    const answer = response(
      { item: link('Q1'), kind: link(canton.also![0]) },
      { item: link('Q2'), kind: link(canton.id) },
      { item: link('Q2'), kind: link(canton.also![0]) },
    );
    expect(toFacts(answer, ['Q1', 'Q2']).map(describePlace)).toEqual([
      ['Q1', ['canton'], []],
      ['Q2', ['canton'], []],
    ]);
  });

  it('keeps every country of a river', () => {
    const answer = response(kindRow('Q1', 'river'), countryRow('Q1', 'BY'), countryRow('Q1', 'LT'));
    expect(describePlace(toFacts(answer, ['Q1'])[0])).toEqual(['Q1', ['river'], ['BY', 'LT']]);
  });

  it('keeps the parts of a country, and which of them is inside another', () => {
    const answer = response(
      partRow('Q1', 'FR-60', 'Oise', 'FR-HDF'),
      partRow('Q1', 'FR-HDF', 'Hauts-de-France'),
    );
    expect(toFacts(answer, ['Q1'])[0][1].parts).toEqual([
      { code: 'FR-60', name: 'Oise', within: 'FR-HDF' },
      { code: 'FR-HDF', name: 'Hauts-de-France', within: undefined },
    ]);
  });

  it('leaves out whole countries, and parts that are disputed as such', () => {
    const answer = response(
      partRow('Q1', 'GB', 'United Kingdom'),
      partRow('Q1', 'GB-UKM', 'United Kingdom'),
      partRow('Q1', 'RS-KM', 'Kosovo and Metohija'),
      partRow('Q1', 'CN-TW', 'Taiwan Province'),
    );
    expect(toFacts(answer, ['Q1'])[0][1].parts).toEqual([]);
  });

  it('gives empty lists for a place that Wikidata says nothing about', () => {
    expect(toFacts(response(), ['Q1'])).toEqual([['Q1', { kinds: [], countries: [], parts: [] }]]);
  });
});

describe('KINDS', () => {
  it('has each kind and each word once', () => {
    for (const key of ['id', 'one', 'many'] as const) {
      expect(new Set(KINDS.map((kind) => kind[key])).size).toBe(KINDS.length);
    }
  });
});
