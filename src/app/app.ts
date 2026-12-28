import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { LANGUAGES } from './models/language';
import { DescribedTrailsService } from './services/described-trails-service';
import { EditFeedService } from './services/edit-feed-service';
import { HighlightService } from './services/highlight-service';
import { MotionService } from './services/motion-service';
import { PlaybackService } from './services/playback-service';
import { RecentEditsService } from './services/recent-edits-service';
import { TrailService } from './services/trail-service';
import { EditMap } from './components/edit-map/edit-map';
import { TrailList } from './components/trail-list/trail-list';

@Component({
  imports: [DatePipe, DecimalPipe, EditMap, TrailList],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
  // --fade is how long everything on the page takes to fade.
  host: {
    '[style.--fade]': "motion.on() ? '700ms' : '0ms'",
    '(document:keydown.escape)': 'highlight.stepBack()',
  },
})
export class App {
  protected readonly connected = inject(EditFeedService).connected;
  protected readonly motion = inject(MotionService);
  protected readonly playback = inject(PlaybackService);
  protected readonly trails = inject(TrailService);
  protected readonly described = inject(DescribedTrailsService);
  protected readonly highlight = inject(HighlightService);
  private readonly recent = inject(RecentEditsService);

  protected readonly languageCount = Object.keys(LANGUAGES).length;

  /** Trails light up by themselves in the order of the list, once the recent edits have played. */
  protected readonly turns = computed(() =>
    this.playback.isLive() ? this.described.trails().map(({ editor }) => editor) : [],
  );
  /** What the list says while it has no trails. */
  protected readonly emptyText = computed(() => {
    if (!this.playback.isLive()) return 'Looking for the first trails…';
    if (!this.connected()) {
      return 'There is no connection to Wikipedia right now. The app keeps trying, and trails appear here once it is back.';
    }
    // Without the last 20 minutes, trails have to form from new edits. The loaded edits themselves
    // say nothing about that, because old ones are forgotten.
    if (this.recent.articleKeys().size === 0) {
      return 'Looking for the first trails… This can take a few minutes.';
    }
    // Wikidata is still being asked about the places.
    if (this.trails.places().length === 0 || this.trails.trails().length > 0) {
      return 'Looking for the first trails…';
    }
    return 'Nobody is working through several places right now. New trails appear here by themselves.';
  });
  /** The lit trail in words. */
  protected readonly caption = computed(() => {
    // The note takes its place.
    if (this.highlight.opened()) return [];
    const editor = this.highlight.trail()?.editor;
    return this.described.trails().filter((trail) => trail.editor === editor);
  });

  /** Opens the first place of the chosen trail. */
  protected follow(): void {
    const trail = this.highlight.find(this.highlight.selected());
    if (trail) this.highlight.open(trail.stops[0].place, trail.editor);
  }
}
