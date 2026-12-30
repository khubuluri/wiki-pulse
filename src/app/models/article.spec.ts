import { articleUrl } from './article';

describe('articleUrl', () => {
  it('leads to the article in its own language', () => {
    expect(articleUrl({ language: 'de', title: 'Alte Brücke' })).toBe(
      'https://de.wikipedia.org/wiki/Alte_Br%C3%BCcke',
    );
  });

  it('keeps signs that mean something else in an address', () => {
    expect(articleUrl({ language: 'en', title: 'Who? #1/2 & 50%' })).toBe(
      'https://en.wikipedia.org/wiki/Who%3F_%231%2F2_%26_50%25',
    );
  });
});
