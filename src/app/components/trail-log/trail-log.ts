import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Trail } from '../../models/trail';
import { trailColor } from '../../services/trail-colors';
import { TrailService } from '../../services/trail-service';
import { MIN_PLACES, isLit } from '../../services/trails';

/** Temporary: shows the trail data as text until trails are drawn on the map. */
@Component({
  imports: [DatePipe, DecimalPipe],
  selector: 'app-trail-log',
  styleUrl: './trail-log.scss',
  templateUrl: './trail-log.html',
})
export class TrailLog {
  private readonly trailService = inject(TrailService);

  protected readonly minPlaces = MIN_PLACES;
  protected readonly color = trailColor;

  protected readonly placedEditCount = computed(() => this.trailService.placedEdits().length);

  private readonly now = this.trailService.now;

  private readonly lit = computed(() =>
    newestFirst(
      this.trailService
        .groups()
        .filter((group) => isLit(group, this.now(), this.trailService.keepMs())),
    ),
  );

  protected readonly sections = computed(() => [
    { title: 'Trails', groups: newestFirst(this.trailService.trails()) },
    { title: '2 of 3 places', groups: this.lit().filter(({ stops }) => stops.length === 2) },
    { title: '1 of 3 places', groups: this.lit().filter(({ stops }) => stops.length === 1) },
  ]);

  /** In a quiet hour, an editor can have two groups. */
  protected key({ editor, stops }: Trail): string {
    return `${editor} ${stops[0].time.getTime()}`;
  }

  /** Time until the trail disappears, as a date so that the template can format it. */
  protected timeLeft(group: Trail): Date {
    return new Date(
      Math.max(0, newestTime(group) + this.trailService.keepMs() - this.now().getTime()),
    );
  }
}

function newestFirst(groups: readonly Trail[]): Trail[] {
  return [...groups].sort((a, b) => newestTime(b) - newestTime(a));
}

function newestTime({ stops }: Trail): number {
  return Math.max(...stops.map(({ time }) => time.getTime()));
}
