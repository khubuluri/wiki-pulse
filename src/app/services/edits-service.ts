import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { scan } from 'rxjs';
import { WikiEdit } from '../models/wiki-edit';
import { EditFeedService } from './edit-feed-service';
import { RecentEditsService } from './recent-edits-service';

const LATEST_EDITS = 50;

/** Every edit we know of: those loaded when the page opened, and those from the live feed. */
@Injectable({ providedIn: 'root' })
export class EditsService {
  private readonly recent = inject(RecentEditsService).edits;
  private readonly live = toSignal(
    inject(EditFeedService).edits$.pipe(
      scan((edits: readonly WikiEdit[], edit) => [...edits, edit], []),
    ),
    { initialValue: [] },
  );

  /** In no particular order. An edit that was both loaded and received live appears once. */
  readonly all = computed(() => uniqueById([...this.recent(), ...this.live()]));

  /** Newest first. */
  readonly latest = computed(() =>
    uniqueById([...newest(this.recent()), ...this.live().slice(-LATEST_EDITS)])
      .sort(newestFirst)
      .slice(0, LATEST_EDITS),
  );
}

function newest(edits: readonly WikiEdit[]): WikiEdit[] {
  return [...edits].sort(newestFirst).slice(0, LATEST_EDITS);
}

function newestFirst(a: WikiEdit, b: WikiEdit): number {
  return b.time.getTime() - a.time.getTime();
}

function uniqueById(edits: readonly WikiEdit[]): WikiEdit[] {
  return [...new Map(edits.map((edit) => [edit.id, edit])).values()];
}
