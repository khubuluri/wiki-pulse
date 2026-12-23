import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { endWith, filter, map, switchMap, take, takeWhile, tap } from 'rxjs';
import { articleKey } from '../models/article';
import { Place } from '../models/place';
import { PlacedEdit } from '../models/trail';
import { ConfirmedPlacesService } from './confirmed-places-service';
import { EditsService } from './edits-service';
import { PlaybackService } from './playback-service';
import { RecentEditsService } from './recent-edits-service';
import { MAX_GAP_MS, findTrails, isLit } from './trails';

/** With fewer trails than this when the page opens, it is a quiet hour. */
const MIN_TRAILS = 4;
/** In quiet hours, trails stay this long after their last new place instead of 15 minutes. */
const QUIET_KEEP_MS = 35 * 60_000;

/** Joins edits with the places they are about, and finds what is happening now. */
@Injectable({ providedIn: 'root' })
export class TrailService {
  private readonly allEdits = inject(EditsService).all;
  private readonly playback = inject(PlaybackService);
  private readonly recent = inject(RecentEditsService);
  private readonly placeByArticle = inject(ConfirmedPlacesService).placeByArticle;

  private readonly edits = computed(() => {
    const playhead = this.playback.playhead();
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

  private readonly allTrails = computed(() => findTrails(this.placedEdits()));
  /** How many trails got a new place in the last 15 minutes. */
  private readonly currentCount = computed(
    () => this.allTrails().filter((trail) => isLit(trail, this.now())).length,
  );
  private readonly currentCount$ = toObservable(this.currentCount);

  /**
   * Decided once, when the loaded edits have been played. If there are too few trails, loads
   * earlier edits and keeps trails longer, until there are enough current ones.
   */
  readonly isQuiet = toSignal(
    toObservable(this.playback.isLive).pipe(
      filter((isLive) => isLive),
      take(1),
      // Without any loaded edits, something went wrong. That says nothing about the hour.
      filter(() => this.recent.edits().length > 0 && this.currentCount() < MIN_TRAILS),
      tap(() => this.recent.loadEarlier()),
      switchMap(() => this.currentCount$),
      takeWhile((count) => count < MIN_TRAILS),
      map(() => true),
      endWith(false),
    ),
    { initialValue: false },
  );

  /** How long trails and places stay after their last edit. */
  readonly keepMs = computed(() => (this.isQuiet() ? QUIET_KEEP_MS : MAX_GAP_MS));

  readonly trails = computed(() =>
    this.allTrails().filter((trail) => isLit(trail, this.now(), this.keepMs())),
  );

  /** Every editor's places, including those with too few for a trail yet. */
  readonly groups = computed(() => findTrails(this.placedEdits(), 1));

  /** Places in a lit trail, and any others edited recently. Each appears once. */
  readonly places = computed<readonly Place[]>(() => {
    const oldest = this.now().getTime() - this.keepMs();
    const recent = this.editsAtPlaces().filter(({ time }) => time.getTime() >= oldest);
    const shown = [...this.trails().flatMap(({ stops }) => stops), ...recent];
    return [...new Map(shown.map(({ place }) => [place.id, place])).values()];
  });
}
