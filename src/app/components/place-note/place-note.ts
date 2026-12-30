import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { articleUrl } from '../../models/article';
import { LANGUAGES } from '../../models/language';
import { Picture } from '../../models/place-details';
import { HighlightService, OpenedPlace } from '../../services/highlight-service';
import { PlaceDetailsService } from '../../services/place-details-service';
import { TrailService } from '../../services/trail-service';
import { isSidewaysKey } from './arrow-keys';
import { toCoordinates, toTimeAgo } from './note-words';

/** Where the line to the dot starts, beside the note. */
const START = { x: 404, y: 230, bend: 440 };
/** For a single edit, a longer line would cross half of the world. In a trail, the dot is in the middle. */
const LONGEST_LINE = 400;
/** Very wide and very tall photos lose their edges instead of the space for the words. */
const SHAPE = { widest: 2, tallest: 1.3, usual: 1.5 };

/** What the visitor reads about one place, joined to its dot by a thin line. */
@Component({
  selector: 'app-place-note',
  styleUrl: './place-note.scss',
  templateUrl: './place-note.html',
})
export class PlaceNote {
  readonly opened = input.required<OpenedPlace>();
  /** Where the place is on the screen. */
  readonly dot = input<{ readonly x: number; readonly y: number }>();
  readonly freeWidth = input.required<number>();

  protected readonly highlight = inject(HighlightService);
  /** Scrolls on small screens. */
  private readonly rest = viewChild.required<ElementRef<HTMLElement>>('rest');
  private readonly article = viewChild.required<ElementRef<HTMLElement>>('article');
  private readonly now = inject(TrailService).now;
  private readonly detailsService = inject(PlaceDetailsService);

  protected readonly place = computed(() => this.opened().place);
  protected readonly details = rxResource({
    params: () => this.place(),
    stream: ({ params }) => this.detailsService.load(params),
  });
  protected readonly coordinates = computed(() => toCoordinates(this.place()));
  protected readonly edited = computed(() => {
    const { article, time } = this.opened();
    return `edited in ${LANGUAGES[article.language]} ${toTimeAgo(time, this.now())}`;
  });
  /** The edited article, if the note shows the one in another language. */
  protected readonly original = computed(() => {
    const { article } = this.opened();
    if (!this.details.hasValue() || this.details.value().language === article.language)
      return undefined;
    return { language: LANGUAGES[article.language], url: articleUrl(article) };
  });

  private readonly stops = computed(
    () => this.highlight.find(this.opened().editor)?.stops.map(({ place }) => place) ?? [],
  );
  private readonly index = computed(() =>
    this.stops().findIndex(({ id }) => id === this.place().id),
  );
  protected readonly before = computed(() => this.stops()[this.index() - 1]);
  protected readonly next = computed(() => this.stops()[this.index() + 1]);
  protected readonly position = computed(() => ({
    number: this.index() + 1,
    count: this.stops().length,
  }));

  /** Such as "Gori, city in Georgia, 2 of 5". Empty until the article is there, so it is said once. */
  protected readonly announcement = computed(() => {
    if (this.details.error()) return `${this.place().title}, the article could not be loaded`;
    if (this.details.isLoading() || !this.details.hasValue()) return '';
    const { title, description } = this.details.value();
    const { number, count } = untracked(this.position);
    return [title, description, number > 0 && `${number} of ${count}`].filter(Boolean).join(', ');
  });

  /** Whether the visitor goes through this trail, instead of only looking at one place. */
  private readonly isFollowing = linkedSignal({
    // Only another trail starts this again, not another place of the same one.
    source: computed(() => this.opened().editor),
    computation: () => false,
  });

  /** How long the trail was when this place was opened. */
  private readonly countBefore = linkedSignal({
    source: this.opened,
    computation: () => untracked(this.stops).length,
  });
  protected readonly hasGrown = computed(() => this.stops().length > this.countBefore());
  /** There was no next place until now. */
  protected readonly goesOn = computed(
    () => this.hasGrown() && this.position().number === this.countBefore(),
  );

  protected readonly line = computed(() => {
    const dot = this.dot();
    if (!dot || dot.x > this.freeWidth()) return undefined;
    const { x, y, bend } = START;
    if (this.stops().length === 0 && Math.hypot(dot.x - bend, dot.y - y) > LONGEST_LINE)
      return undefined;
    return dot.x > bend + 10 ? `${x},${y} ${bend},${y} ${dot.x - 8},${dot.y - 3}` : undefined;
  });

  constructor() {
    effect(() => {
      // The opened place comes first. Whoever only looks at one place of each trail would soon use
      // up all requests of a minute.
      if (this.isFollowing() && !this.details.isLoading())
        this.detailsService.loadAhead(this.stops().slice(this.index() + 1));
    });
    effect(() => {
      this.place();
      this.rest().nativeElement.scrollTop = 0;
    });
    afterNextRender(() => {
      if (this.highlight.isKeyboardInNote()) this.focus();
    });
    // Before the map gets the key, which would move sideways.
    const onKey = (event: KeyboardEvent) => this.onKey(event);
    document.addEventListener('keydown', onKey, { capture: true });
    inject(DestroyRef).onDestroy(() =>
      document.removeEventListener('keydown', onKey, { capture: true }),
    );
  }

  protected shape(picture: Picture | undefined): number {
    if (!picture) return SHAPE.usual;
    return Math.min(SHAPE.widest, Math.max(SHAPE.tallest, picture.width / picture.height));
  }

  /** Up, down, plus and minus still move the map. */
  private onKey(event: KeyboardEvent): void {
    if (!isSidewaysKey(event) || this.stops().length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    // Holding the key would rush through the whole trail.
    if (!event.repeat) this.goTo(event.key === 'ArrowLeft' ? this.before() : this.next());
  }

  private focus(): void {
    this.article().nativeElement.focus({ preventScroll: true });
  }

  protected onFocus({ target }: FocusEvent): void {
    this.highlight.isKeyboardInNote.set((target as HTMLElement).matches(':focus-visible'));
  }

  /** Nowhere to go means that the focus was lost, or that the note is closing. */
  protected onBlur({ relatedTarget }: FocusEvent): void {
    if (relatedTarget) this.highlight.isKeyboardInNote.set(false);
  }

  /** The button disappears, so the focus goes to the whole note first. */
  protected tryAgain(): void {
    this.focus();
    this.details.reload();
  }

  protected goTo(place: OpenedPlace['place'] | undefined): void {
    if (!place) return;
    this.isFollowing.set(true);
    this.highlight.open(place, this.opened().editor);
  }
}
