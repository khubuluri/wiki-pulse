import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WikiEdit } from '../models/wiki-edit';
import { EditFeedService } from './edit-feed-service';
import { RecentEditsService } from './recent-edits-service';

const LATEST_EDITS = 50;

/** The edits loaded when the page opened, and those from the live feed, until they are forgotten. */
@Injectable({ providedIn: 'root' })
export class EditsService {
  private readonly recent = inject(RecentEditsService);
  private readonly live = signal<readonly WikiEdit[]>([]);
  private readonly forgottenCount = signal(0);

  /** In no particular order. An edit that was both loaded and received live appears once. */
  readonly all = computed(() => uniqueById([...this.recent.edits(), ...this.live()]));

  /** Includes the edits that have been forgotten since. */
  readonly receivedCount = computed(() => this.all().length + this.forgottenCount());

  /** Newest first. */
  readonly latest = computed(() =>
    uniqueById([...newest(this.recent.edits()), ...this.live().slice(-LATEST_EDITS)])
      .sort(newestFirst)
      .slice(0, LATEST_EDITS),
  );

  constructor() {
    inject(EditFeedService)
      .edits$.pipe(takeUntilDestroyed())
      .subscribe((edit) => this.live.update((edits) => [...edits, edit]));
  }

  /** Frees the memory of edits that are no longer needed. */
  forget(ids: ReadonlySet<string>): void {
    if (ids.size === 0) return;
    this.forgottenCount.update((count) => count + ids.size);
    this.live.update((edits) => edits.filter(({ id }) => !ids.has(id)));
    this.recent.forget(ids);
  }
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
