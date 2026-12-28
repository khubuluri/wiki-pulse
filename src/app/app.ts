import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { LANGUAGES } from './models/language';
import { DescribedTrailsService } from './services/described-trails-service';
import { EditFeedService } from './services/edit-feed-service';
import { HighlightService } from './services/highlight-service';
import { MotionService } from './services/motion-service';
import { PlaybackService } from './services/playback-service';
import { TrailService } from './services/trail-service';
import { EditMap } from './components/edit-map/edit-map';
import { TrailList } from './components/trail-list/trail-list';

@Component({
  imports: [DatePipe, DecimalPipe, EditMap, TrailList],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
  // How long everything on the page takes to fade.
  host: { '[style.--fade]': "motion.on() ? '700ms' : '0ms'" },
})
export class App {
  protected readonly connected = inject(EditFeedService).connected;
  protected readonly motion = inject(MotionService);
  protected readonly playback = inject(PlaybackService);
  protected readonly trails = inject(TrailService);
  protected readonly described = inject(DescribedTrailsService);
  private readonly highlight = inject(HighlightService);

  protected readonly languageCount = Object.keys(LANGUAGES).length;

  /** Trails light up by themselves in the order of the list, once the recent edits have played. */
  protected readonly turns = computed(() =>
    this.playback.isLive() ? this.described.trails().map(({ editor }) => editor) : [],
  );
  /** The lit trail in words. */
  protected readonly caption = computed(() => {
    const editor = this.highlight.trail()?.editor;
    return this.described.trails().filter((trail) => trail.editor === editor);
  });
}
