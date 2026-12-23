import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { EditFeedService } from './services/edit-feed-service';
import { EditsService } from './services/edits-service';
import { PlaybackService } from './services/playback-service';
import { TrailService } from './services/trail-service';
import { EditList } from './components/edit-list/edit-list';
import { EditMap } from './components/edit-map/edit-map';
import { TrailLog } from './components/trail-log/trail-log';

@Component({
  imports: [DatePipe, EditList, EditMap, TrailLog],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly connected = inject(EditFeedService).connected;
  protected readonly edits = inject(EditsService);
  protected readonly playback = inject(PlaybackService);
  protected readonly trails = inject(TrailService);
}
