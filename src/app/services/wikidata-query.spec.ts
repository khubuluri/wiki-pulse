import { KINDS } from '../models/kind';
import { FactsResponse, factsQuery, toFacts } from './wikidata-query';

const link = (id: string) => ({ value: `http://www.wikidata.org/entity/${id}` });
const kindRow = (item: string, one: string) => ({
  item: link(item),
  kind: link(KINDS.find((kind) => kind.one === one)!.id),
});
const countryRow = (item: string, code: string) => ({ item: link(item), country: { value: code } });
const response = (...bindings: FactsResponse['results']['bindings']) => ({ results: { bindings } });

describe('factsQuery', () => {
  it('asks about these places and every kind we have a word for', () => {
    const query = factsQuery(['Q994', 'Q25475']);
    expect(query).toContain('VALUES ?item { wd:Q994 wd:Q25475 }');
    const ids = KINDS.flatMap(({ id, also = [] }) => [id, ...also]);
    for (const id of ids) expect(query).toContain(`wd:${id} `);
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

  it('gives empty lists for a place that Wikidata says nothing about', () => {
    expect(toFacts(response(), ['Q1'])).toEqual([['Q1', { kinds: [], countries: [] }]]);
  });
});

describe('KINDS', () => {
  it('has each kind and each word once', () => {
    for (const key of ['id', 'one', 'many'] as const) {
      expect(new Set(KINDS.map((kind) => kind[key])).size).toBe(KINDS.length);
    }
  });
});
