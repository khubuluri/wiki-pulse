import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WikiEdit } from '../models/wiki-edit';
import { EditFeedService } from './edit-feed-service';
import { RecentEditsService } from './recent-edits-service';

/** The edits loaded when the page opened, and those from the live feed, until they are forgotten. */
@Injectable({ providedIn: 'root' })
export class EditsService {
  private readonly recent = inject(RecentEditsService);
  private readonly live = signal<readonly WikiEdit[]>([]);

  /** In no particular order. An edit that was both loaded and received live appears once. */
  readonly all = computed(() => uniqueById([...this.recent.edits(), ...this.live()]));

  constructor() {
    inject(EditFeedService)
      .edits$.pipe(takeUntilDestroyed())
      .subscribe((edit) => this.live.update((edits) => [...edits, edit]));
  }

  /** Frees the memory of edits that are no longer needed. */
  forget(ids: ReadonlySet<string>): void {
    if (ids.size === 0) return;
    this.live.update((edits) => edits.filter(({ id }) => !ids.has(id)));
    this.recent.forget(ids);
  }
}

function uniqueById(edits: readonly WikiEdit[]): WikiEdit[] {
  return [...new Map(edits.map((edit) => [edit.id, edit])).values()];
}
