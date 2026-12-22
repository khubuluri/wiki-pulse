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

/** Returns the edit if a human changed an English Wikipedia article, otherwise `null`. */
export function toHumanArticleEdit(change: RecentChange): WikiEdit | null {
  const isArticleEdit =
    change.meta.domain !== 'canary' &&
    change.wiki === 'enwiki' &&
    change.namespace === ARTICLE_NAMESPACE &&
    (change.type === 'edit' || change.type === 'new');

  if (!isArticleEdit || change.bot !== false || !change.title || !change.title_url) {
    return null;
  }

  return {
    id: change.meta.id,
    title: change.title,
    url: change.title_url,
    time: new Date(change.meta.dt),
  };
}
