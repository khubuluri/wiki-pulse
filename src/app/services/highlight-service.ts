import { Injectable, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { LanguageCode } from '../models/language';
import { Place } from '../models/place';
import { TrailService } from './trail-service';

/** The place whose note is open. */
export interface OpenedPlace {
  readonly place: Place;
  /** When it was last edited, and in which language. */
  readonly time: Date;
  readonly language: LanguageCode;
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
  /** The trail that lights up by itself. */
  readonly automatic = signal<string | undefined>(undefined);

  /** Looked up each time, so that it grows and disappears along with the trail itself. */
  readonly trail = computed(
    () => this.find(this.hovered()) ?? this.find(this.selected()) ?? this.find(this.automatic()),
  );

  constructor() {
    effect(() => {
      const editor = this.selected();
      if (editor && !this.find(editor)) this.selected.set(undefined);
    });
  }

  /** Opens the note about a place, as part of this trail if there is one. */
  open(place: Place, editor?: string): void {
    if (this.selected() !== editor) this.selected.set(editor);
    const last = this.trailService.lastEdit(place.id);
    const time = last?.time ?? this.trailService.now();
    this.opened.set({ place, time, language: (last?.place ?? place).language, editor });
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
