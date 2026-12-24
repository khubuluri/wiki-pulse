const ids = new Map<string, string>();

/**
 * Swaps a username for a random ID, so the rest of the app never sees the name.
 * The link between them exists only in this tab's memory, and is gone after a reload.
 */
export function privateEditorId(username: string): string {
  let id = ids.get(username);
  if (!id) {
    id = crypto.randomUUID();
    ids.set(username, id);
  }
  return id;
}
