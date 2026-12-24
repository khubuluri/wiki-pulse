import { languageOfWiki } from '../models/language';
import { WikiEdit } from '../models/wiki-edit';
import { privateEditorId } from './private-editors';

/** The fields we use from Wikimedia's `recentchange` events. Canary events omit most of them. */
export interface RecentChange {
  readonly meta: { readonly domain?: string };
  /** When the edit was saved, in seconds. `meta.dt` is when it was announced, which is a little later. */
  readonly timestamp?: number;
  readonly wiki?: string;
  readonly type?: string;
  readonly namespace?: number;
  readonly bot?: boolean;
  /** A username. Read only by `toHumanArticleEdit`, which swaps it for a random ID. */
  readonly user?: string;
  readonly revision?: { readonly new?: number | null };
  readonly title?: string;
  readonly title_url?: string;
}

const ARTICLE_NAMESPACE = 0;

/** Returns the edit if a human changed a Wikipedia article in one of our languages, or `null`. */
export function toHumanArticleEdit(change: RecentChange): WikiEdit | null {
  const language = languageOfWiki(change.wiki);
  const isArticleEdit =
    change.meta.domain !== 'canary' &&
    change.namespace === ARTICLE_NAMESPACE &&
    (change.type === 'edit' || change.type === 'new');

  if (!language || !isArticleEdit || change.bot !== false) return null;
  if (!change.title || !change.title_url) return null;
  if (!change.revision?.new || !change.timestamp) return null;

  return {
    id: `${language}:${change.revision.new}`,
    editor: change.user ? privateEditorId(change.user) : null,
    language,
    title: change.title,
    url: change.title_url,
    time: new Date(change.timestamp * 1000),
  };
}
