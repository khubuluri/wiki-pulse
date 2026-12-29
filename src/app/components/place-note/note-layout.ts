/** Where the note is: beside the map's free part, in the place of the list, or below a strip of the map. */
export type NoteLayout = 'beside' | 'list' | 'below';

/** How much of the map stays free above the note, when that is below it. */
export const STRIP = 0.56;

/** The same sizes as in place-note.scss and app.scss. */
export function noteLayout(): NoteLayout {
  const isLandscape = (width: string) =>
    matchMedia(`(orientation: landscape) and (width >= ${width})`).matches;
  if (isLandscape('70rem')) return 'beside';
  return isLandscape('35rem') ? 'list' : 'below';
}
