import { languageOfWiki } from '../models/language';
import { WikiEdit } from '../models/wiki-edit';

/** The fields we use from Wikimedia's `recentchange` events. Canary events omit most of them. */
export interface RecentChange {
  readonly meta: { readonly id: string; readonly domain?: string; readonly dt: string };
  readonly wiki?: string;
  readonly type?: string;
  readonly namespace?: number;
  readonly bot?: boolean;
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

  if (!language || !isArticleEdit || change.bot !== false || !change.title || !change.title_url) {
    return null;
  }

  return {
    id: change.meta.id,
    language,
    title: change.title,
    url: change.title_url,
    time: new Date(change.meta.dt),
  };
}
