import { WikiEdit } from '../models/wiki-edit';

/**
 * The IDs of edits that nothing needs any more. Edits at places stay for as long as their editor
 * has a recent one, so that forgetting never shortens a trail.
 */
export function findOldEdits(
  edits: readonly WikiEdit[],
  isAtPlace: (edit: WikiEdit) => boolean,
  oldest: Date,
): ReadonlySet<string> {
  const activeEditors = new Set(
    edits.filter((edit) => edit.time >= oldest && isAtPlace(edit)).map(({ editor }) => editor),
  );
  // Edits by hidden editors are never part of a trail.
  activeEditors.delete(null);

  return new Set(
    edits
      .filter((edit) => edit.time < oldest && !(activeEditors.has(edit.editor) && isAtPlace(edit)))
      .map(({ id }) => id),
  );
}
