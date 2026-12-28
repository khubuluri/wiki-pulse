import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, endWith, first, interval, map, switchMap, takeWhile, timeout } from 'rxjs';
import { MotionService } from './motion-service';
import { LOAD_MINUTES, RecentEditsService } from './recent-edits-service';

const PLAYBACK_MS = 10_000;
const TICK_MS = 100;
/** If nothing has loaded by then, go live without it. */
const MAX_WAIT_MS = 10_000;

/**
 * Plays the loaded edits in the order they happened, so that visitors see trails form.
 * With motion off, or once it is turned off, they are all there at once.
 */
@Injectable({ providedIn: 'root' })
export class PlaybackService {
  private readonly motion = inject(MotionService);
  private readonly recentEdits = inject(RecentEditsService).edits;

  /** From 0, before the edits have loaded, to 1, when everything has been played. */
  private readonly progress = toSignal(
    toObservable(this.recentEdits).pipe(
      first((edits) => edits.length > 0),
      timeout({ first: MAX_WAIT_MS, with: () => EMPTY }),
      switchMap(() => {
        const startedAt = performance.now();
        return interval(TICK_MS).pipe(
          map(() => (performance.now() - startedAt) / PLAYBACK_MS),
          takeWhile((progress) => progress < 1 && this.motion.on()),
        );
      }),
      endWith(1),
    ),
    { initialValue: 0 },
  );

  readonly isLive = computed(() => this.progress() === 1);

  private readonly newestLoaded = computed(() =>
    this.recentEdits().reduce((newest, { time }) => Math.max(newest, time.getTime()), 0),
  );

  /** Edits after this moment are not shown yet. There is no such moment once we are live. */
  readonly playhead = computed(() => {
    if (this.isLive()) return null;
    const left = (1 - this.progress()) * LOAD_MINUTES * 60_000;
    return new Date(this.newestLoaded() - left);
  });
}
