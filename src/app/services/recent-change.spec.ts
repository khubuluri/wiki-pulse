import { recentChange } from '../../testing';
import { RecentChange, toHumanArticleEdit } from './recent-change';

describe('toHumanArticleEdit', () => {
  it('keeps a human edit to a Wikipedia article', () => {
    expect(toHumanArticleEdit(recentChange())).toEqual({
      id: 'en:1',
      editor: expect.any(String),
      language: 'en',
      title: 'Tbilisi',
      url: 'https://en.wikipedia.org/wiki/Tbilisi',
      time: new Date('2026-12-22T15:00:00Z'),
    });
  });

  it('knows which language was edited', () => {
    expect(toHumanArticleEdit(recentChange({ wiki: 'kawiki' }))?.language).toBe('ka');
  });

  it('never lets the username through', () => {
    const user = 'Example username';
    expect(JSON.stringify(toHumanArticleEdit(recentChange({ user })))).not.toContain(user);
  });

  it('gives an editor one ID in every language, and other editors different ones', () => {
    const editorOf = (overrides: Partial<RecentChange>) =>
      toHumanArticleEdit(recentChange(overrides))?.editor;

    expect(editorOf({ user: 'A', wiki: 'frwiki' })).toBe(editorOf({ user: 'A' }));
    expect(editorOf({ user: 'B' })).not.toBe(editorOf({ user: 'A' }));
  });

  it('keeps edits with a hidden editor, without an ID for them', () => {
    expect(toHumanArticleEdit(recentChange({ user: undefined }))?.editor).toBeNull();
  });

  it('identifies an edit by its language and revision number', () => {
    const edit = toHumanArticleEdit(recentChange({ wiki: 'kawiki', revision: { new: 42 } }));
    expect(edit?.id).toBe('ka:42');
  });

  it('keeps new articles', () => {
    expect(toHumanArticleEdit(recentChange({ type: 'new' }))).not.toBeNull();
  });

  it.each([
    ['bot edits', { bot: true }],
    ['languages we do not follow', { wiki: 'eowiki' }],
    ['other projects', { wiki: 'wikidatawiki' }],
    ['talk pages', { namespace: 1 }],
    ['category changes', { type: 'categorize' }],
    ['log entries', { type: 'log' }],
    ['changes without a revision', { revision: { new: null } }],
    ['canary events', { meta: { domain: 'canary' } }],
  ])('drops %s', (_, overrides) => {
    expect(toHumanArticleEdit(recentChange(overrides))).toBeNull();
  });
});
