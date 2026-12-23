import { Component, inject } from '@angular/core';
import { CoordinatesService } from './services/coordinates-service';
import { EditFeedService } from './services/edit-feed-service';
import { EditList } from './components/edit-list/edit-list';
import { EditMap } from './components/edit-map/edit-map';
import { TrailLog } from './components/trail-log/trail-log';

@Component({
  imports: [EditList, EditMap, TrailLog],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly feed = inject(EditFeedService);
  protected readonly places = inject(CoordinatesService).places;
}
