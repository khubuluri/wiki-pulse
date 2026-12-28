import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  GeoJSONSource,
  Map as MapLibreMap,
  MapMouseEvent,
  PaddingOptions,
  getVersion,
  setWorkerUrl,
} from 'maplibre-gl';
import type { ExpressionSpecification } from 'maplibre-gl';
import { fromEvent, map as mapTo, merge, startWith, switchMap, timer } from 'rxjs';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { HighlightService } from '../../services/highlight-service';
import { MotionService } from '../../services/motion-service';
import { toBounds, toDots, toLine } from './map-features';
import { applyStyle } from './map-style';

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const DOTS = 'dots';
const GLOW = 'glow';
const LINE = 'line';
const CORES = 'cores';
const SINGLE_EDIT_COLOR = '#f1e6c8';
/** How close to a dot, in pixels, counts as pointing at it. */
const REACH = 6;
/** The part of the world that has to fit on a wide screen, from Alaska's coast to Japan and beyond. */
const WORLD = { west: -132, east: 156, latitude: 27 };
/** The same as in app.scss, in pixels. */
const WIDE_SCREEN = 768;
const LIST_WIDTH = 370;
/** The width of the whole world at zoom 0. It doubles with each step. */
const WORLD_PIXELS = 512;
const MAX_ZOOM = 22;
/** Trails smaller than this on the screen look like a single light. */
const ONE_LIGHT_PIXELS = 30;
/** How long the map takes to fly to a trail and back. */
const FLIGHT_MS = 3_000;
/** Street level. Without a limit, places close together would fill the screen with one building. */
const MAX_TRAIL_ZOOM = 14;
/** How long each trail lights up while nobody touches the map. */
const HIGHLIGHT_MS = 5_000;
/** How long after the last touch that starts again. */
const IDLE_MS = 10_000;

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
  /** The editors whose trails light up one after another while nobody touches the map. */
  readonly turns = input<readonly string[]>([]);

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  /** Set once the map is ready for data. */
  private readonly map = signal<MapLibreMap | undefined>(undefined);

  private readonly highlight = inject(HighlightService);
  private readonly motion = inject(MotionService);
  /** Remembered so that it carries on from there after a touch. */
  private lastAutomatic: string | undefined;

  /** Whether the map is at a trail, instead of showing the world. */
  private isAtTrail = false;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const map = new MapLibreMap({
        container: this.container().nativeElement,
        style: DARK_STYLE_URL,
        // The app has its own switch for this.
        reduceMotion: false,
      });
      destroyRef.onDestroy(() => map.remove());
      map.jumpTo(worldView(map));

      map.on('load', () => {
        applyStyle(map);
        addLayers(map);
        this.followPointer(map);
        this.highlightWhenIdle(map, destroyRef);
        this.map.set(map);
      });
    });

    effect(() => {
      const map = this.map();
      const highlighted = this.highlight.trail();
      const dots = toDots(this.places(), this.trails(), highlighted);
      void map?.getSource<GeoJSONSource>(DOTS)?.setData(dots);
      void map?.getSource<GeoJSONSource>(LINE)?.setData(toLine(highlighted));
    });

    effect(() => {
      const map = this.map();
      const editor = this.highlight.selected();
      // A trail that grows does not move the map.
      if (!map) return;
      untracked(() => {
        const trail = this.highlight.find(editor);
        if (trail || this.isAtTrail) this.goTo(map, trail);
        this.isAtTrail = trail !== undefined;
      });
    });

    effect(() => {
      const map = this.map();
      const isOn = this.motion.on();
      // Without motion, the map stops at once when it is let go after dragging.
      map?.dragPan.enable(isOn ? undefined : { maxSpeed: 0 });
      // Turned off during a flight, the map is there right away.
      if (map?.isMoving() && !isOn) {
        untracked(() => this.goTo(map, this.highlight.find(this.highlight.selected())));
      }
    });
  }

  private followPointer(map: MapLibreMap): void {
    map.on('mousemove', (event) => {
      const editor = this.editorAt(map, event);
      this.highlight.hovered.set(editor);
      map.getCanvas().style.cursor = editor ? 'pointer' : '';
    });
    map.on('mouseout', () => this.highlight.hovered.set(undefined));
    // Tapping does the same on touch screens, where there is no pointing.
    map.on('click', (event) => this.highlight.selected.set(this.editorAt(map, event)));
  }

  /** Flies to a trail or back to the world, or jumps there with motion off. */
  private goTo(map: MapLibreMap, trail: Trail | undefined): void {
    const duration = this.motion.on() ? FLIGHT_MS : 0;
    if (trail) {
      const padding = paddingFor(map);
      map.fitBounds(toBounds(trail), { padding, maxZoom: MAX_TRAIL_ZOOM, duration });
    } else {
      map.flyTo({ ...worldView(map), duration });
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
          this.highlight.automatic.set(undefined);
          return timer(wait, HIGHLIGHT_MS);
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => this.highlight.automatic.set(this.nextToHighlight(map)));
  }

  private nextToHighlight(map: MapLibreMap): string | undefined {
    const candidates = this.turns().filter((editor) =>
      isOnScreen(this.highlight.find(editor), map),
    );
    const current = candidates.findIndex((editor) => editor === this.lastAutomatic);
    this.lastAutomatic = candidates[(current + 1) % candidates.length];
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

/** The part of the map that the list does not cover. It only lies on the map on wide screens. */
function freeWidth(map: MapLibreMap): number {
  const { clientWidth } = map.getContainer();
  return window.innerWidth >= WIDE_SCREEN ? clientWidth - LIST_WIDTH : clientWidth;
}

/** As far out as needed to see every continent, but not twice. Phones show only a part. */
function worldView(map: MapLibreMap) {
  const width = freeWidth(map);
  const { west, east, latitude } = WORLD;
  const zoom = Math.max(1, Math.log2((width * 360) / (east - west) / WORLD_PIXELS));
  return {
    center: [(west + east) / 2, latitude] as [number, number],
    zoom,
    padding: { top: 0, bottom: 0, left: 0, right: map.getContainer().clientWidth - width },
  };
}

/** Keeps the dots of a trail clear of the edges, and of the caption at the bottom. */
function paddingFor(map: MapLibreMap): PaddingOptions {
  const { clientWidth, clientHeight } = map.getContainer();
  const top = Math.min(110, clientHeight * 0.15);
  const side = Math.min(80, clientWidth * 0.15);
  return { top, bottom: Math.min(180, clientHeight * 0.45), left: side, right: side };
}

function isOnScreen(trail: Trail | undefined, map: MapLibreMap): boolean {
  const { clientHeight } = map.getContainer();
  const width = freeWidth(map);
  return !!trail?.stops.some(({ place }) => {
    const { x, y } = map.project([place.longitude, place.latitude]);
    return x >= 0 && x <= width && y >= 0 && y <= clientHeight;
  });
}

/**
 * Grows with the space between the places of the highlighted trail on the screen, so that places
 * close together stay separate lights. A trail too small for that shines as one full light.
 * Everything outside the trail gets the last value.
 */
function bySpace(
  perPixel: number,
  min: number,
  max: number,
  otherwise: ExpressionSpecification | number = max,
): ExpressionSpecification {
  const stops = Array.from({ length: MAX_ZOOM + 1 }, (_, zoom) => {
    const pixels = WORLD_PIXELS * 2 ** zoom;
    const separate = ['min', max, ['*', ['get', 'gap'], pixels * perPixel]];
    const together = ['*', max, ['-', 1, ['*', ['get', 'span'], pixels / ONE_LIGHT_PIXELS]]];
    return [zoom, ['case', ['has', 'gap'], ['max', min, separate, together], otherwise]];
  });
  return ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as ExpressionSpecification;
}

function addLayers(map: MapLibreMap): void {
  // By default the map leaves out points of a line, which gives the curves corners.
  map.addSource(LINE, { type: 'geojson', data: toLine(), tolerance: 0 });
  map.addSource(DOTS, { type: 'geojson', data: toDots([], []) });

  map.addLayer({
    id: LINE,
    type: 'line',
    source: LINE,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': bySpace(0.05, 0.6, 1.4),
      'line-opacity': bySpace(0.03, 0.5, 0.8),
    },
  });
  map.addLayer({
    id: GLOW,
    type: 'circle',
    source: DOTS,
    filter: ['get', 'highlighted'],
    paint: {
      'circle-radius': bySpace(0.75, 7, 18),
      'circle-color': ['get', 'color'],
      'circle-opacity': bySpace(0.03, 0.3, 0.7),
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
      'circle-radius': bySpace(0.3, 2, 6, ['case', ['has', 'color'], 4, 2]),
      'circle-opacity': [
        'case',
        ['get', 'dimmed'],
        ['case', ['has', 'color'], 0.35, 0.25],
        ['case', ['has', 'color'], 1, 0.45],
      ],
    },
  });
  // The bright centre that turns the dots of the highlighted trail into lights.
  map.addLayer({
    id: CORES,
    type: 'circle',
    source: DOTS,
    filter: ['get', 'highlighted'],
    paint: { 'circle-radius': bySpace(0.12, 0.9, 2.4), 'circle-color': '#fffaf0' },
  });
}
