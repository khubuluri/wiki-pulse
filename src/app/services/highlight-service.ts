import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { TrailService } from './trail-service';

/** Which trail is lit, shared by the map and the list. Trails are identified by their editor. */
@Injectable({ providedIn: 'root' })
export class HighlightService {
  private readonly trails = inject(TrailService).trails;

  /** The trail being pointed at, on the map or in the list. */
  readonly hovered = signal<string | undefined>(undefined);
  /** The trail last clicked or tapped. Choosing it once more counts too, to fly there again. */
  readonly selected = signal<string | undefined>(undefined, { equal: () => false });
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

  find(editor: string | undefined) {
    return this.trails().find((trail) => trail.editor === editor);
  }
}
