import { Injectable, computed, inject } from '@angular/core';
import { articleKey } from '../models/article';
import { Place } from '../models/place';
import { PlacedEdit } from '../models/trail';
import { ConfirmedPlacesService } from './confirmed-places-service';
import { EditsService } from './edits-service';
import { PlaybackService } from './playback-service';
import { MAX_GAP_MS, findTrails, isLit } from './trails';

/** Joins edits with the places they are about, and finds what is happening now. */
@Injectable({ providedIn: 'root' })
export class TrailService {
  private readonly allEdits = inject(EditsService).all;
  private readonly playhead = inject(PlaybackService).playhead;
  private readonly placeByArticle = inject(ConfirmedPlacesService).placeByArticle;

  private readonly edits = computed(() => {
    const playhead = this.playhead();
    return playhead ? this.allEdits().filter(({ time }) => time <= playhead) : this.allEdits();
  });

  /** The time of the newest edit shown. Unlike the visitor's own clock, it is never wrong. */
  readonly now = computed(
    () => new Date(this.edits().reduce((newest, { time }) => Math.max(newest, time.getTime()), 0)),
  );

  private readonly editsAtPlaces = computed(() => {
    const placeByArticle = this.placeByArticle();
    return this.edits().flatMap(({ editor, time, ...article }) => {
      const place = placeByArticle.get(articleKey(article));
      return place ? [{ editor, place, time }] : [];
    });
  });

  /** Leaves out edits without a visible editor, because they cannot be joined to a trail. */
  readonly placedEdits = computed<readonly PlacedEdit[]>(() =>
    this.editsAtPlaces().flatMap(({ editor, ...edit }) => (editor ? [{ editor, ...edit }] : [])),
  );

  /** Trails that got a new place in the last 15 minutes. */
  readonly trails = computed(() =>
    findTrails(this.placedEdits()).filter((trail) => isLit(trail, this.now())),
  );

  /** Every editor's places, including those with too few for a trail yet. */
  readonly groups = computed(() => findTrails(this.placedEdits(), 1));

  /** Places in a lit trail, and any others edited in the last 15 minutes. Each appears once. */
  readonly places = computed<readonly Place[]>(() => {
    const oldest = this.now().getTime() - MAX_GAP_MS;
    const recent = this.editsAtPlaces().filter(({ time }) => time.getTime() >= oldest);
    const shown = [...this.trails().flatMap(({ stops }) => stops), ...recent];
    return [...new Map(shown.map(({ place }) => [place.id, place])).values()];
  });
}
