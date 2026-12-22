import { recentChange } from '../../testing';
import { toHumanArticleEdit } from './recent-change';

describe('toHumanArticleEdit', () => {
  it('keeps a human edit to an English Wikipedia article', () => {
    expect(toHumanArticleEdit(recentChange())).toEqual({
      id: 'event-1',
      title: 'Tbilisi',
      url: 'https://en.wikipedia.org/wiki/Tbilisi',
      time: new Date('2026-12-22T15:00:00Z'),
    });
  });

  it('keeps new articles', () => {
    expect(toHumanArticleEdit(recentChange({ type: 'new' }))).not.toBeNull();
  });

  it.each([
    ['bot edits', { bot: true }],
    ['other languages', { wiki: 'frwiki' }],
    ['other projects', { wiki: 'wikidatawiki' }],
    ['talk pages', { namespace: 1 }],
    ['category changes', { type: 'categorize' }],
    ['log entries', { type: 'log' }],
    ['canary events', { meta: { id: 'x', domain: 'canary', dt: '2026-12-22T15:00:00Z' } }],
  ])('drops %s', (_, overrides) => {
    expect(toHumanArticleEdit(recentChange(overrides))).toBeNull();
  });
});
