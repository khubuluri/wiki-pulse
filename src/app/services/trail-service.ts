import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { scan } from 'rxjs';
import { articleKey } from '../models/article';
import { PlacedEdit } from '../models/trail';
import { WikiEdit } from '../models/wiki-edit';
import { CoordinatesService } from './coordinates-service';
import { EditFeedService } from './edit-feed-service';
import { findTrails } from './trails';

/** Joins edits with the places they are about, and finds the trails in them. */
@Injectable({ providedIn: 'root' })
export class TrailService {
  private readonly placeByArticle = inject(CoordinatesService).placeByArticle;

  private readonly edits = toSignal(
    inject(EditFeedService).edits$.pipe(
      scan((edits: readonly WikiEdit[], edit) => [...edits, edit], []),
    ),
    { initialValue: [] },
  );

  /** Leaves out edits without a visible editor, because they cannot be joined to a trail. */
  readonly placedEdits = computed<readonly PlacedEdit[]>(() => {
    const placeByArticle = this.placeByArticle();
    return this.edits().flatMap(({ editor, time, ...article }) => {
      const place = placeByArticle.get(articleKey(article));
      return editor && place ? [{ editor, place, time }] : [];
    });
  });

  /** Every editor's places, including those with too few for a trail yet. */
  readonly groups = computed(() => findTrails(this.placedEdits(), 1));
}
