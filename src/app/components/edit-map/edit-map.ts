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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  GeoJSONSource,
  Map as MapLibreMap,
  MapMouseEvent,
  getVersion,
  setWorkerUrl,
} from 'maplibre-gl';
import { fromEvent, map as mapTo, merge, startWith, switchMap, timer } from 'rxjs';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { toBounds, toDots, toLine } from './map-features';

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const DOTS = 'dots';
const GLOW = 'glow';
const LINE = 'line';
const SINGLE_EDIT_COLOR = '#c8ccd4';
/** How close to a dot, in pixels, counts as pointing at it. */
const REACH = 6;
/** What the map shows when it opens, and after a trail is closed. */
const WORLD: { center: [number, number]; zoom: number } = { center: [0, 20], zoom: 1 };
/** How long the map takes to fly to a trail and back. */
const FLIGHT_MS = 3_000;
/** Space around a trail in pixels, so that its dots stay clear of the edges. */
const TRAIL_PADDING = 80;
/** Street level. Without a limit, places close together would fill the screen with one building. */
const MAX_TRAIL_ZOOM = 14;
/** How long each trail lights up while nobody touches the map. */
const HIGHLIGHT_MS = 5_000;
/** How long after the last touch that starts again. */
const IDLE_MS = 10_000;
/** Trails smaller than this many pixels look like a single dot, so they are skipped. */
const MIN_SIZE = 30;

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
  /** Lights up one trail after another while nobody touches the map. */
  readonly autoHighlight = input(false);

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  /** Set once the map is ready for data. */
  private readonly map = signal<MapLibreMap | undefined>(undefined);

  /** The editors of the trails being pointed at, and last clicked or tapped. */
  private readonly hovered = signal<string | undefined>(undefined);
  private readonly selected = signal<string | undefined>(undefined);
  /** The editor of the trail that lights up by itself. */
  private readonly automatic = signal<string | undefined>(undefined);
  /** Remembered so that it carries on from there after a touch. */
  private lastAutomatic: string | undefined;

  /** Looked up each time, so that it grows and disappears along with the trail itself. */
  private readonly highlighted = computed(() => {
    const find = (editor?: string) => this.trails().find((trail) => trail.editor === editor);
    return find(this.hovered()) ?? find(this.selected()) ?? find(this.automatic());
  });

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const map = new MapLibreMap({
        container: this.container().nativeElement,
        style: DARK_STYLE_URL,
        ...WORLD,
        // Flies even if the system asks for less motion, until the app has its own switch for it.
        reduceMotion: false,
      });
      destroyRef.onDestroy(() => map.remove());

      map.on('load', () => {
        addLayers(map);
        this.followPointer(map);
        this.highlightWhenIdle(map, destroyRef);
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
    // Tapping does the same on touch screens, where there is no pointing.
    map.on('click', (event) => this.select(map, this.editorAt(map, event)));
  }

  /** Keeps a trail highlighted and flies to it, or goes back to the world without one. */
  private select(map: MapLibreMap, editor: string | undefined): void {
    const wasSelected = this.selected() !== undefined;
    this.selected.set(editor);

    const trail = this.trails().find((candidate) => candidate.editor === editor);
    if (trail) {
      map.fitBounds(toBounds(trail), {
        padding: TRAIL_PADDING,
        maxZoom: MAX_TRAIL_ZOOM,
        duration: FLIGHT_MS,
      });
    } else if (wasSelected) {
      map.flyTo({ ...WORLD, duration: FLIGHT_MS });
    }
  }

  private highlightWhenIdle(map: MapLibreMap, destroyRef: DestroyRef): void {
    const element = this.container().nativeElement;
    // Not mouse movement: browsers can report it for a mouse that lies still, and pointing at a
    // trail comes before the automatic highlight anyway.
    const touches = ['mousedown', 'touchstart', 'wheel', 'keydown'];

    merge(...touches.map((name) => fromEvent(element, name, { passive: true })))
      .pipe(
        mapTo(() => IDLE_MS),
        startWith(0),
        // Every touch clears the highlight and starts the wait again.
        switchMap((wait) => {
          this.automatic.set(undefined);
          return timer(wait, HIGHLIGHT_MS);
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => this.automatic.set(this.nextToHighlight(map)));
  }

  private nextToHighlight(map: MapLibreMap): string | undefined {
    if (!this.autoHighlight()) return undefined;

    const candidates = this.trails().filter((trail) => isVisible(trail, map));
    const current = candidates.findIndex(({ editor }) => editor === this.lastAutomatic);
    this.lastAutomatic = candidates[(current + 1) % candidates.length]?.editor;
    return this.lastAutomatic;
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

/** Whether enough of the trail is on screen, and large enough, to look like a trail. */
function isVisible({ stops }: Trail, map: MapLibreMap): boolean {
  const { clientWidth, clientHeight } = map.getContainer();
  const points = stops
    .map(({ place }) => map.project([place.longitude, place.latitude]))
    .filter(({ x, y }) => x >= 0 && x <= clientWidth && y >= 0 && y <= clientHeight);
  const size = (values: number[]) => Math.max(...values) - Math.min(...values);

  return Math.max(size(points.map(({ x }) => x)), size(points.map(({ y }) => y))) >= MIN_SIZE;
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
