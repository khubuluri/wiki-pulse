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
import type { FeatureCollection, Point } from 'geojson';
import { GeoJSONSource, Map as MapLibreMap, getVersion, setWorkerUrl } from 'maplibre-gl';
import { Place } from '../../models/place';

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const SOURCE_ID = 'edits';

// angular.json copies this file from the package. The version keeps browsers from using an old copy.
setWorkerUrl(new URL(`maplibre-gl-worker.mjs?v=${getVersion()}`, document.baseURI).href);

@Component({
  selector: 'app-edit-map',
  styleUrl: './edit-map.scss',
  templateUrl: './edit-map.html',
})
export class EditMap {
  readonly places = input.required<readonly Place[]>();

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly source = signal<GeoJSONSource | undefined>(undefined);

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
        map.addSource(SOURCE_ID, { type: 'geojson', data: toFeatures([]) });
        map.addLayer({
          id: SOURCE_ID,
          type: 'circle',
          source: SOURCE_ID,
          paint: { 'circle-radius': 5, 'circle-color': '#ffb703' },
        });
        this.source.set(map.getSource<GeoJSONSource>(SOURCE_ID));
      });
    });

    effect(() => {
      void this.source()?.setData(toFeatures(this.places()));
    });
  }
}

function toFeatures(places: readonly Place[]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: places.map(({ title, longitude, latitude }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: { title },
    })),
  };
}
