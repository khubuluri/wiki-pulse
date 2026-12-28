import { Injectable, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { endWith, filter, map, switchMap, take, takeWhile, tap } from 'rxjs';
import { articleKey } from '../models/article';
import { Place } from '../models/place';
import { PlacedEdit, Trail } from '../models/trail';
import { WikiEdit } from '../models/wiki-edit';
import { ConfirmedPlacesService } from './confirmed-places-service';
import { EditsService } from './edits-service';
import { findOldEdits } from './old-edits';
import { PlaybackService } from './playback-service';
import { LOAD_MINUTES, RecentEditsService } from './recent-edits-service';
import { MAX_GAP_MS, findTrails, isLit } from './trails';

/** With fewer trails than this when the page opens, it is a quiet hour. */
const MIN_TRAILS = 4;
/** In quiet hours, trails stay this long after their last new place instead of 15 minutes. */
const QUIET_KEEP_MS = 35 * 60_000;
/** Edits are kept in memory this much longer than on the map, in case their place is found late. */
const SPARE_MS = 10 * 60_000;
/** A trail dims this long before it leaves, in this many steps. */
const LEAVING_MS = 3 * 60_000;
const LEAVING_STEPS = 10;
/** An edit counts as new for this long. Checking its place can take a few seconds. */
const NEW_MS = 60_000;

/** Joins edits with the places they are about, and finds what is happening now. */
@Injectable({ providedIn: 'root' })
export class TrailService {
  private readonly editsService = inject(EditsService);
  private readonly allEdits = this.editsService.all;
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

  /** All edits of the last 20 minutes, with or without a place. Older ones are kept for a while. */
  readonly recentCount = computed(() => {
    const oldest = this.now().getTime() - LOAD_MINUTES * 60_000;
    return this.edits().filter(({ time }) => time.getTime() >= oldest).length;
  });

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

  /**
   * The lit trails. In a quiet hour an editor can have two, and then only the newest is shown.
   * Most edits change neither these nor the places, and then the map is not drawn again.
   */
  readonly trails = computed<readonly Trail[]>(
    () => {
      const lit = this.allTrails().filter((trail) => isLit(trail, this.now(), this.keepMs()));
      return [...new Map(lit.map((trail) => [trail.editor, trail])).values()];
    },
    { equal: (a, b) => isSameList(a, b, isSameTrail) },
  );

  /**
   * How much is left of the trails that leave soon, by editor: from 1 down to 0. The others are not
   * in here. It goes in steps, because the map is drawn again for every change.
   */
  readonly leaving = computed<ReadonlyMap<string, number>>(
    () => {
      const leaving = new Map<string, number>();
      for (const { editor, stops } of this.trails()) {
        const age = this.now().getTime() - stops[stops.length - 1].time.getTime();
        const step = Math.ceil(((this.keepMs() - age) / LEAVING_MS) * LEAVING_STEPS);
        if (step < LEAVING_STEPS) leaving.set(editor, step / LEAVING_STEPS);
      }
      return leaving;
    },
    { equal: (a, b) => a.size === b.size && [...a].every(([key, left]) => b.get(key) === left) },
  );

  /** Places in a lit trail, and any others edited recently. Each appears once. */
  readonly places = computed<readonly Place[]>(
    () => {
      const oldest = this.now().getTime() - this.keepMs();
      const recent = this.editsAtPlaces().filter(({ time }) => time.getTime() >= oldest);
      const shown = [...this.trails().flatMap(({ stops }) => stops), ...recent];
      return [...new Map(shown.map(({ place }) => [place.id, place])).values()];
    },
    { equal: (a, b) => isSameList(a, b, Object.is) },
  );

  private readonly minute = computed(() => Math.floor(this.now().getTime() / 60_000));

  constructor() {
    toObservable(this.minute)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.forgetOldEdits());
  }

  /** Whether a place was edited just now, and not only loaded just now. */
  isNew({ id }: Place): boolean {
    const oldest = this.now().getTime() - NEW_MS;
    return this.editsAtPlaces().some(
      ({ place, time }) => place.id === id && time.getTime() >= oldest,
    );
  }

  private forgetOldEdits(): void {
    const oldest = new Date(this.now().getTime() - this.keepMs() - SPARE_MS);
    const placeByArticle = this.placeByArticle();
    const isAtPlace = (edit: WikiEdit) => placeByArticle.has(articleKey(edit));
    this.editsService.forget(findOldEdits(this.allEdits(), isAtPlace, oldest));
  }
}

function isSameList<T>(a: readonly T[], b: readonly T[], isSame: (a: T, b: T) => boolean): boolean {
  return a.length === b.length && a.every((item, index) => isSame(item, b[index]));
}

function isSameTrail(a: Trail, b: Trail): boolean {
  return (
    a.editor === b.editor &&
    isSameList(
      a.stops,
      b.stops,
      (one, other) => one.place === other.place && one.time.getTime() === other.time.getTime(),
    )
  );
}
