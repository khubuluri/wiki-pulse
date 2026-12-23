import { languageOfWiki } from '../models/language';
import { WikiEdit } from '../models/wiki-edit';
import { privateEditorId } from './private-editors';

/** The fields we use from Wikimedia's `recentchange` events. Canary events omit most of them. */
export interface RecentChange {
  readonly meta: { readonly id: string; readonly domain?: string; readonly dt: string };
  readonly wiki?: string;
  readonly type?: string;
  readonly namespace?: number;
  readonly bot?: boolean;
  /** A username. Read only by `toHumanArticleEdit`, which swaps it for a random ID. */
  readonly user?: string;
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
  if (!change.title || !change.title_url || !change.user) return null;

  return {
    id: change.meta.id,
    editor: privateEditorId(change.user),
    language,
    title: change.title,
    url: change.title_url,
    time: new Date(change.meta.dt),
  };
}
