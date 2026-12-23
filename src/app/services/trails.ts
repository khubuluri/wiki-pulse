import { PlacedEdit, Trail, TrailStop } from '../models/trail';

export const MIN_PLACES = 3;
/** Only a new place counts: editing the same place again does not extend a trail. */
export const MAX_GAP_MS = 15 * 60_000;

/** Finds every trail in these edits, lit or faded. Edits may repeat and come in any order. */
export function findTrails(edits: readonly PlacedEdit[], minPlaces = MIN_PLACES): Trail[] {
  return [...groupByEditor(edits)].flatMap(([editor, ownEdits]) =>
    splitAtGaps(ownEdits.sort(byTime))
      .filter((stops) => stops.length >= minPlaces)
      .map((stops) => ({ editor, stops })),
  );
}

/** A trail stays lit until its newest place is too old, normally more than 15 minutes. */
export function isLit({ stops }: Trail, now: Date, keepMs = MAX_GAP_MS): boolean {
  return stops.some(({ time }) => now.getTime() - time.getTime() <= keepMs);
}

function groupByEditor(edits: readonly PlacedEdit[]): Map<string, PlacedEdit[]> {
  const groups = new Map<string, PlacedEdit[]>();
  for (const edit of edits) {
    const group = groups.get(edit.editor);
    if (group) {
      group.push(edit);
    } else {
      groups.set(edit.editor, [edit]);
    }
  }
  return groups;
}

function splitAtGaps(edits: readonly PlacedEdit[]): TrailStop[][] {
  const groups: TrailStop[][] = [];

  for (const { place, time } of edits) {
    const current = groups.at(-1);
    const newest = current?.at(-1);
    if (!current || !newest || time.getTime() - newest.time.getTime() > MAX_GAP_MS) {
      groups.push([{ place, time }]);
    } else if (!current.some((stop) => stop.place.id === place.id)) {
      current.push({ place, time });
    }
  }

  return groups;
}

/** Edits in the same second are ordered by place, so a trail never depends on arrival order. */
function byTime(a: PlacedEdit, b: PlacedEdit): number {
  return a.time.getTime() - b.time.getTime() || a.place.id.localeCompare(b.place.id);
}
