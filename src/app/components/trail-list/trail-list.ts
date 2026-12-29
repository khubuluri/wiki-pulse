import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { DescribedTrail } from '../../models/described-trail';
import { HighlightService } from '../../services/highlight-service';

/** What people are working on right now, one line per trail. */
@Component({
  selector: 'app-trail-list',
  styleUrl: './trail-list.scss',
  templateUrl: './trail-list.html',
  host: {
    '(pointerenter)': 'hasPointer.set(true)',
    '(pointerleave)': 'hasPointer.set(false)',
    '(focusout)': 'hasFocus.set(false)',
  },
})
export class TrailList {
  readonly trails = input.required<readonly DescribedTrail[]>();
  readonly emptyText = input.required<string>();

  protected readonly highlight = inject(HighlightService);
  protected readonly hasPointer = signal(false);
  /** Only counts the keyboard. */
  protected readonly hasFocus = signal(false);
  private readonly isBeingRead = computed(() => this.hasPointer() || this.hasFocus());

  /** Lines keep their places while somebody reads them. New ones join at the end until then. */
  protected readonly shown = linkedSignal<
    { trails: readonly DescribedTrail[]; isBeingRead: boolean },
    readonly DescribedTrail[]
  >({
    source: () => ({ trails: this.trails(), isBeingRead: this.isBeingRead() }),
    computation: ({ trails, isBeingRead }, previous) =>
      isBeingRead && previous ? inOrderOf(previous.value, trails) : trails,
  });

  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // The keyboard comes back from a note that has closed to where it was before.
    afterRenderEffect(() => {
      const { opened, isKeyboardInNote } = this.highlight;
      if (opened() || !untracked(isKeyboardInNote)) return;
      isKeyboardInNote.set(false);
      this.element.nativeElement.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    });
  }

  /** Flies to a trail on the map, or back to the world. */
  protected toggle(editor: string, item: HTMLElement): void {
    const { selected } = this.highlight;
    selected.set(selected() === editor ? undefined : editor);
    // The button that has just appeared may be below the edge of the list.
    afterNextRender(() => item.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
  }

  /** The button is removed with the focus on it, and not every browser reports that. */
  protected follow(): void {
    this.hasFocus.set(false);
    this.highlight.hovered.set(undefined);
    this.highlight.follow('keyboard');
  }

  /** A click or tap also moves the focus, but would leave the trail lit afterwards. */
  protected onFocus({ target }: FocusEvent, editor: string): void {
    if (!(target as HTMLElement).matches(':focus-visible')) return;
    this.hasFocus.set(true);
    this.highlight.hovered.set(editor);
  }
}

function inOrderOf(
  before: readonly DescribedTrail[],
  trails: readonly DescribedTrail[],
): readonly DescribedTrail[] {
  const byEditor = new Map(trails.map((trail) => [trail.editor, trail]));
  const known = new Set(before.map(({ editor }) => editor));
  return [
    ...before.flatMap(({ editor }) => byEditor.get(editor) ?? []),
    ...trails.filter(({ editor }) => !known.has(editor)),
  ];
}
