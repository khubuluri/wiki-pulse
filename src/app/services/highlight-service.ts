import { Injectable, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { map, of, switchMap, timer } from 'rxjs';
import { Article } from '../models/article';
import { Place } from '../models/place';
import { Kept, TrailService } from './trail-service';

/** How long a trail or a place stays on the map after somebody looked at it. */
const KEEP_MS = 60_000;

/** The place whose note is open. */
export interface OpenedPlace {
  readonly place: Place;
  /** When it was last edited, and which of its articles, as each language has its own. */
  readonly time: Date;
  readonly article: Article;
  /** Only in a trail. */
  readonly editor?: string;
}

/** Which trail is lit, shared by the map and the list. Trails are identified by their editor. */
@Injectable({ providedIn: 'root' })
export class HighlightService {
  private readonly trailService = inject(TrailService);
  private readonly trails = this.trailService.trails;

  /** The trail being pointed at, on the map or in the list. */
  readonly hovered = signal<string | undefined>(undefined);
  /** The trail last clicked or tapped. Choosing it once more counts too, to fly there again. */
  readonly selected = signal<string | undefined>(undefined, { equal: () => false });
  /** Choosing a trail, or nothing, closes the note. */
  readonly opened = linkedSignal<string | undefined, OpenedPlace | undefined>({
    source: this.selected,
    computation: () => undefined,
  });
  /** Whether the keyboard is in the note, or belongs there as soon as it opens. */
  readonly isKeyboardInNote = signal(false);
  /** The trail that lights up by itself. */
  readonly automatic = signal<string | undefined>(undefined);

  /** Looked up each time, so that it grows and disappears along with the trail itself. */
  readonly trail = computed(
    () => this.find(this.hovered()) ?? this.find(this.selected()) ?? this.find(this.automatic()),
  );

  /** What the visitor chose, if anything. */
  private readonly chosen = computed<Kept | undefined>(() => {
    const opened = this.opened();
    const editor = this.selected();
    if (editor) return { editor };
    return opened && { place: opened.place };
  });

  constructor() {
    // Nothing disappears while somebody looks at it, or right after that.
    toObservable(this.chosen)
      .pipe(
        switchMap((chosen) => (chosen ? of(chosen) : timer(KEEP_MS).pipe(map(() => undefined)))),
        takeUntilDestroyed(),
      )
      .subscribe((kept) => this.trailService.kept.set(kept));

    effect(() => {
      const editor = this.selected();
      if (editor && !this.find(editor)) this.selected.set(undefined);
    });
  }

  /** Opens the note about a place, as part of this trail if there is one. */
  open(place: Place, editor?: string): void {
    if (this.selected() !== editor) this.selected.set(editor);
    const last = this.trailService.lastEdit(place.id);
    const stop = this.find(editor)?.stops.find((stop) => stop.place.id === place.id);
    // The edits of an old trail may already be forgotten.
    const time = last?.time ?? stop?.time ?? this.trailService.now();
    this.opened.set({ place, time, article: last?.place ?? place, editor });
  }

  /** Opens the first place of the chosen trail. */
  follow(by: 'mouse' | 'keyboard'): void {
    const trail = this.find(this.selected());
    if (!trail) return;
    this.isKeyboardInNote.set(by === 'keyboard');
    this.open(trail.stops[0].place, trail.editor);
  }

  /** Closes the note first, and then the trail. */
  stepBack(): void {
    if (this.opened()) this.opened.set(undefined);
    else if (this.selected()) this.selected.set(undefined);
  }

  find(editor: string | undefined) {
    return this.trails().find((trail) => trail.editor === editor);
  }
}
