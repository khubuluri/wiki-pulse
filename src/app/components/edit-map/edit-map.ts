import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { GeoJSONSource, Map as MapLibreMap, getVersion, setWorkerUrl } from 'maplibre-gl';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { toDots, toLines } from './map-features';

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const DOTS = 'dots';
const LINES = 'lines';
const SINGLE_EDIT_COLOR = '#c8ccd4';

// angular.json copies this file from the package. The version keeps browsers from using an old copy.
setWorkerUrl(new URL(`maplibre-gl-worker.mjs?v=${getVersion()}`, document.baseURI).href);

@Component({
  selector: 'app-edit-map',
  styleUrl: './edit-map.scss',
  templateUrl: './edit-map.html',
})
export class EditMap {
  readonly places = input.required<readonly Place[]>();
  readonly trails = input.required<readonly Trail[]>();

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  /** Set once the map is ready for data. */
  private readonly map = signal<MapLibreMap | undefined>(undefined);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const map = new MapLibreMap({
        container: this.container().nativeElement,
        style: DARK_STYLE_URL,
        center: [0, 20],
        zoom: 1,
      });
      destroyRef.onDestroy(() => map.remove());

      map.on('load', () => {
        addLayers(map);
        this.map.set(map);
      });
    });

    effect(() => {
      const map = this.map();
      void map?.getSource<GeoJSONSource>(DOTS)?.setData(toDots(this.places(), this.trails()));
      void map?.getSource<GeoJSONSource>(LINES)?.setData(toLines(this.trails()));
    });
  }
}

function addLayers(map: MapLibreMap): void {
  map.addSource(LINES, { type: 'geojson', data: toLines([]) });
  map.addSource(DOTS, { type: 'geojson', data: toDots([], []) });

  map.addLayer({
    id: LINES,
    type: 'line',
    source: LINES,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-opacity': 0.8 },
  });
  map.addLayer({
    id: DOTS,
    type: 'circle',
    source: DOTS,
    // Trail places are drawn last, so faint dots never cover them.
    layout: { 'circle-sort-key': ['case', ['has', 'color'], 1, 0] },
    paint: {
      'circle-color': ['case', ['has', 'color'], ['get', 'color'], SINGLE_EDIT_COLOR],
      'circle-radius': ['case', ['has', 'color'], 4.5, 3],
      'circle-opacity': ['case', ['has', 'color'], 1, 0.35],
    },
  });
}
