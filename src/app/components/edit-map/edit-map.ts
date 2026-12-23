import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  GeoJSONSource,
  Map as MapLibreMap,
  MapMouseEvent,
  getVersion,
  setWorkerUrl,
} from 'maplibre-gl';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { toDots, toLine } from './map-features';

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const DOTS = 'dots';
const GLOW = 'glow';
const LINE = 'line';
const SINGLE_EDIT_COLOR = '#c8ccd4';
/** How close to a dot, in pixels, counts as pointing at it. */
const REACH = 6;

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

  /** The editors of the trails being pointed at, and last clicked or tapped. */
  private readonly hovered = signal<string | undefined>(undefined);
  private readonly selected = signal<string | undefined>(undefined);

  /** Looked up each time, so that it grows and disappears along with the trail itself. */
  private readonly highlighted = computed(() => {
    const editor = this.hovered() ?? this.selected();
    return this.trails().find((trail) => trail.editor === editor);
  });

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
        this.followPointer(map);
        this.map.set(map);
      });
    });

    effect(() => {
      const map = this.map();
      const dots = toDots(this.places(), this.trails(), this.highlighted());
      void map?.getSource<GeoJSONSource>(DOTS)?.setData(dots);
      void map?.getSource<GeoJSONSource>(LINE)?.setData(toLine(this.highlighted()));
    });
  }

  private followPointer(map: MapLibreMap): void {
    map.on('mousemove', (event) => {
      const editor = this.editorAt(map, event);
      this.hovered.set(editor);
      map.getCanvas().style.cursor = editor ? 'pointer' : '';
    });
    map.on('mouseout', () => this.hovered.set(undefined));
    // Keeps the trail highlighted, which is also how it works on touch screens.
    map.on('click', (event) => this.selected.set(this.editorAt(map, event)));
  }

  private editorAt(map: MapLibreMap, { point: { x, y } }: MapMouseEvent): string | undefined {
    const [dot] = map.queryRenderedFeatures(
      [
        [x - REACH, y - REACH],
        [x + REACH, y + REACH],
      ],
      { layers: [DOTS], filter: ['has', 'color'] },
    );
    const placeId: unknown = dot?.properties['placeId'];
    // The last trail through a place is the one that gives it its colour.
    return this.trails()
      .filter(({ stops }) => stops.some(({ place }) => place.id === placeId))
      .at(-1)?.editor;
  }
}

function addLayers(map: MapLibreMap): void {
  map.addSource(LINE, { type: 'geojson', data: toLine() });
  map.addSource(DOTS, { type: 'geojson', data: toDots([], []) });

  map.addLayer({
    id: LINE,
    type: 'line',
    source: LINE,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-opacity': 0.8 },
  });
  map.addLayer({
    id: GLOW,
    type: 'circle',
    source: DOTS,
    filter: ['get', 'highlighted'],
    paint: {
      'circle-radius': 18,
      'circle-color': ['get', 'color'],
      'circle-opacity': 0.7,
      // Fades from the centre to the edge, which makes a soft glow.
      'circle-blur': 1,
    },
  });
  map.addLayer({
    id: DOTS,
    type: 'circle',
    source: DOTS,
    // Trail places are drawn after single edits, and the highlighted trail last of all.
    layout: { 'circle-sort-key': ['case', ['get', 'highlighted'], 2, ['has', 'color'], 1, 0] },
    paint: {
      'circle-color': ['case', ['has', 'color'], ['get', 'color'], SINGLE_EDIT_COLOR],
      'circle-radius': ['case', ['has', 'color'], 4.5, 3],
      'circle-opacity': [
        'case',
        ['get', 'dimmed'],
        ['case', ['has', 'color'], 0.25, 0.15],
        ['case', ['has', 'color'], 1, 0.35],
      ],
    },
  });
}
