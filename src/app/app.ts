import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { DescribedTrailsService } from './services/described-trails-service';
import { EditFeedService } from './services/edit-feed-service';
import { EditsService } from './services/edits-service';
import { PlaybackService } from './services/playback-service';
import { TrailService } from './services/trail-service';
import { EditMap } from './components/edit-map/edit-map';
import { TrailList } from './components/trail-list/trail-list';

@Component({
  imports: [DatePipe, EditMap, TrailList],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly connected = inject(EditFeedService).connected;
  protected readonly edits = inject(EditsService);
  protected readonly playback = inject(PlaybackService);
  protected readonly trails = inject(TrailService);
  protected readonly described = inject(DescribedTrailsService);
}
