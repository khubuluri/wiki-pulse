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
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  GeoJSONSource,
  LngLat,
  Map as MapLibreMap,
  MapMouseEvent,
  Marker,
  PaddingOptions,
  Point,
  getVersion,
  setWorkerUrl,
} from 'maplibre-gl';
import type { ExpressionSpecification } from 'maplibre-gl';
import type { Position } from 'geojson';
import { fromEvent, map as mapTo, merge, skip, startWith, switchMap, timer } from 'rxjs';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { HighlightService } from '../../services/highlight-service';
import { MotionService } from '../../services/motion-service';
import { PlaybackService } from '../../services/playback-service';
import { TrailService } from '../../services/trail-service';
import { isSidewaysKey } from '../place-note/arrow-keys';
import { STRIP, noteLayout } from '../place-note/note-layout';
import { PlaceNote } from '../place-note/place-note';
import { toBounds, toDots, toLight, zoomForHops } from './map-features';
import { applyStyle } from './map-style';

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
/** Where that style gets land, water, roads and names from. */
const MAP_SOURCE = 'openmaptiles';
const DOTS = 'dots';
/** Two of them, so that one trail can fade out while the next one fades in. */
const LIGHTS = ['light-1', 'light-2'] as const;
type Light = (typeof LIGHTS)[number];
type Dots = ReturnType<typeof toDots>;
const SINGLE_EDIT_COLOR = '#f1e6c8';
/**
 * The radius in pixels, how soft the edge is, and the opacity of a dot, also while another trail is
 * lit. Only lights are strong.
 */
const TRAIL_DOT = { radius: 3.5, blur: 0.4, normal: 0.8, behind: 0.35 };
const SINGLE_DOT = { radius: 2, blur: 0, normal: 0.45, behind: 0.25 };
/** How close to a dot, in pixels, counts as pointing at it. A finger is less exact than a mouse. */
const REACH = { mouse: 12, touch: 24 };
/** How far the name of a place stays from the edges of the map, for about half of a long name. */
const NAME_MARGIN = 146;
/** The part of the world that has to fit on a wide screen, from Alaska's coast to Japan and beyond. */
const WORLD = { west: -132, east: 156, latitude: 27 };
/** The width of the whole world at zoom 0. It doubles with each step. */
const WORLD_PIXELS = 512;
const MAX_ZOOM = 22;
/** Trails smaller than this on the screen look like a single light. */
const ONE_LIGHT_PIXELS = 30;
/** How long the map takes to fly to a trail and back. */
const FLIGHT_MS = 3_000;
/** Street level. Without a limit, places close together would fill the screen with one building. */
const MAX_TRAIL_ZOOM = 14;
/** How long it takes to a place that is already on the screen. */
const HOP_MS = 1_600;
/** How close the map comes to a place of a trail. Never closer than its town, or further than its country. */
const HOP_ZOOM = { min: 5, max: 13 };
/** How far apart two places of a trail usually are on the screen then, or a third of a small one. */
const HOP_PIXELS = 220;
/** How close the map comes to a single edit: its towns and roads, and still the area around it. */
const SINGLE_ZOOM = 8;
/** The left part of the map that the note lies on when it is beside the free part. */
const NOTE_RIGHT = 384;
/** Where the dot is in the strip above the note. Slightly higher than the middle, because of the credits. */
const IN_STRIP = 0.42;
/** How far from the note a dot has to be. */
const CLEAR_PIXELS = 70;
/** How long a trail takes to light up or go out. The same as --fade in app.ts. */
const FADE_MS = 700;
/** How long each trail lights up while nobody touches the map. */
const HIGHLIGHT_MS = 5_000;
/** How long after the last touch, or after looking at a trail, that starts again. */
const IDLE_MS = 20_000;

// angular.json copies this file from the package. The version keeps browsers from using an old copy.
setWorkerUrl(new URL(`maplibre-gl-worker.mjs?v=${getVersion()}`, document.baseURI).href);

@Component({
  imports: [PlaceNote],
  selector: 'app-edit-map',
  styleUrl: './edit-map.scss',
  templateUrl: './edit-map.html',
  host: {
    '[class.by-keyboard]': 'byKeyboard()',
    '(focusin)': 'onFocus($event)',
  },
})
export class EditMap {
  readonly places = input.required<readonly Place[]>();
  readonly trails = input.required<readonly Trail[]>();
  /** The editors whose trails light up one after another while nobody touches the map. */
  readonly turns = input<readonly string[]>([]);

  /** After a click, browsers would show the outline as soon as any key is pressed. */
  protected readonly byKeyboard = signal(false);

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  /** Fills the part of the map that the list does not cover, also while it says nothing. */
  private readonly notice = viewChild.required<ElementRef<HTMLElement>>('notice');
  private created: MapLibreMap | undefined;
  /** Set once the map is ready for data. */
  private readonly map = signal<MapLibreMap | undefined>(undefined);

  /** Why there is no map, if so. */
  protected readonly problem = signal<'unsupported' | 'not loaded' | undefined>(undefined);

  protected readonly highlight = inject(HighlightService);
  private readonly motion = inject(MotionService);
  private readonly playback = inject(PlaybackService);
  private readonly trailService = inject(TrailService);
  /** What is on the map. Nothing is new to a map that has just loaded. */
  private dots: Dots | undefined;
  /** Every time somebody starts or stops looking at a trail, on the map or in the list. */
  private readonly looks = merge(
    ...[this.highlight.hovered, this.highlight.selected, this.highlight.opened].map((look) =>
      toObservable<unknown>(look).pipe(skip(1)),
    ),
  );
  /** Remembered so that it carries on from there after a touch. */
  private lastAutomatic: string | undefined;

  /** Which of the two lights is on, and for whom. */
  private lit: { light: Light; editor?: string } = { light: LIGHTS[0] };

  /** Where the place of the open note is on the screen. */
  protected readonly dot = signal<Point | undefined>(undefined);

  /** The dot that a click would choose, and where it is on the screen. */
  private readonly pointedAt = signal<{ placeId: string; x: number; y: number } | undefined>(
    undefined,
  );
  protected readonly pointed = computed(() => {
    const at = this.pointedAt();
    const place = this.places().find(({ id }) => id === at?.placeId);
    // The note already has the name of its place.
    if (!at || !place || place.id === this.highlight.opened()?.place.id) return undefined;
    const right = Math.max(NAME_MARGIN, this.freeWidth() - NAME_MARGIN);
    const nameX = Math.min(right, Math.max(NAME_MARGIN, at.x));
    return { place, x: at.x, y: at.y, shift: nameX - at.x, isBelow: at.y < 60 };
  });

  /** Where the map was before it moved for a single edit, unless the visitor has moved it since. */
  private beforeNote: { center: LngLat; zoom: number } | undefined;

  /** Whether the map is at a trail, instead of showing the world. */
  private isAtTrail = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Before the map gets the key, which would move sideways.
    fromEvent<KeyboardEvent>(document, 'keydown', { capture: true })
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((event) => this.onKey(event));

    afterNextRender(() => {
      const map = this.createMap();
      this.created = map;
      this.highlightWhenIdle(map, destroyRef);
      if (!map) return;
      destroyRef.onDestroy(() => map.remove());
      map.jumpTo(worldView(map, this.freeWidth()));
      this.keepClearOfList(map);
      this.followPointer(map);

      // Before the first picture, so that the map never shows in its original colours.
      map.on('style.load', () => {
        applyStyle(map);
        addLayers(map);
        this.map.set(map);
      });
      this.watchLoading(map);
      fromEvent(window, 'online')
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe(() => {
          if (this.problem()) this.loadAgain();
        });
    });

    effect(() => {
      const map = this.map();
      const highlighted = this.highlight.trail();
      const dots = toDots(this.places(), this.trails(), highlighted);
      if (!map) return;
      void map.getSource<GeoJSONSource>(DOTS)?.setData(dots);
      untracked(() => {
        this.light(map, highlighted);
        this.showChanges(map, this.dots, dots);
      });
      this.dots = dots;
    });

    effect(() => {
      const map = this.map();
      const editor = this.highlight.selected();
      const opened = this.highlight.opened();
      // A trail that grows does not move the map.
      if (!map) return;
      untracked(() => {
        const trail = this.highlight.find(editor);
        this.findDot(map);
        if (opened) this.goToPlace(map, opened.place, trail);
        else if (trail || this.isAtTrail) this.goTo(map, trail);
        else this.moveBack(map);
        // For a single edit opened from a trail, the map only goes back when that is closed.
        this.isAtTrail = trail !== undefined || (opened !== undefined && this.isAtTrail);
      });
    });

    effect(() => {
      const map = this.map();
      const isOn = this.motion.on();
      // Without motion, the map stops at once when it is let go after dragging.
      map?.dragPan.enable(isOn ? undefined : { maxSpeed: 0 });
      // Turned off during a flight, the map is there right away.
      if (map?.isMoving() && !isOn) {
        untracked(() => this.goToChosen(map));
      }
    });
  }

  protected onFocus({ target }: FocusEvent): void {
    this.byKeyboard.set((target as HTMLElement).matches(':focus-visible'));
  }

  /** → starts the chosen trail. Once a note is open, the note goes on from there. */
  private onKey(event: KeyboardEvent): void {
    const { selected, opened } = this.highlight;
    if (event.key !== 'ArrowRight' || !isSidewaysKey(event)) return;
    if (!selected() || opened()) return;
    // Somebody who went to the map with the keyboard wants to move it.
    if (this.byKeyboard() && this.container().nativeElement.contains(document.activeElement))
      return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) this.highlight.follow('keyboard');
  }

  /** Lets new places light up once, and those that leave fade out. */
  private showChanges(map: MapLibreMap, before: Dots | undefined, after: Dots): void {
    // During the opening playback, places come and go everywhere anyway.
    if (!before || !this.playback.isLive() || !this.motion.on() || document.hidden) return;

    for (const { geometry, properties } of missingFrom(before, after)) {
      // Many old places can also arrive at once, for example after the computer slept.
      if (!this.trailService.isNew(properties.placeId)) continue;
      const element = addAnimated(map, geometry.coordinates, 'new-place');
      if (!properties.color) continue;
      element.classList.add('in-trail');
      element.style.setProperty('--color', properties.color);
    }
    for (const { geometry, properties } of missingFrom(after, before)) {
      const { color, dimmed } = properties;
      const element = addAnimated(map, geometry.coordinates, 'old-place');
      const { radius, blur, normal, behind } = color ? TRAIL_DOT : SINGLE_DOT;
      element.style.setProperty('--size', `${radius * 2}px`);
      element.style.setProperty('--core', `${(1 - blur) * 100}%`);
      element.style.setProperty('--color', color ?? SINGLE_EDIT_COLOR);
      element.style.setProperty('--opacity', `${dimmed ? behind : normal}`);
    }
  }

  /** Fades from the lit trail to this one, or shows it at once with motion off. */
  private light(map: MapLibreMap, trail: Trail | undefined): void {
    if (trail?.editor !== this.lit.editor) {
      const duration = this.motion.on() ? FADE_MS : 0;
      const [next] = LIGHTS.filter((light) => light !== this.lit.light);
      setBrightness(map, this.lit.light, 0, duration);
      if (trail) setBrightness(map, next, 1, duration);
      this.lit = { light: next, editor: trail?.editor };
    }
    if (trail) void map.getSource<GeoJSONSource>(this.lit.light)?.setData(toLight(trail));
  }

  private createMap(): MapLibreMap | undefined {
    try {
      return new MapLibreMap({
        container: this.container().nativeElement,
        style: DARK_STYLE_URL,
        // The app has its own switch for this.
        reduceMotion: false,
      });
    } catch (error) {
      console.error(error);
      this.problem.set('unsupported');
      return undefined;
    }
  }

  /** Without a single tile there is no map. After that, a missing one is only a small gap. */
  private watchLoading(map: MapLibreMap): void {
    let hasTiles = false;
    map.on('sourcedata', ({ sourceId, tile }) => {
      if (sourceId !== MAP_SOURCE || !tile || hasTiles) return;
      hasTiles = true;
      this.problem.set(undefined);
    });
    map.on('error', ({ error }) => {
      console.error(error);
      if (!hasTiles) this.problem.set('not loaded');
    });
  }

  protected loadAgain(): void {
    this.problem.set(undefined);
    this.map.set(undefined);
    this.dots = undefined;
    this.lit = { light: LIGHTS[0] };
    this.created?.setStyle(DARK_STYLE_URL, { diff: false });
  }

  private freeWidth(): number {
    return this.notice().nativeElement.clientWidth;
  }

  /** The list moves from below the map to its side when a phone is turned, for example. */
  private keepClearOfList(map: MapLibreMap): void {
    const covered = () => map.getContainer().clientWidth - this.freeWidth();
    let before = covered();
    map.on('resize', () => {
      if (covered() === before) return;
      before = covered();
      map.jumpTo({ center: map.getCenter(), padding: listPadding(map, this.freeWidth()) });
      if (this.highlight.opened() || this.highlight.selected()) this.goToChosen(map);
    });
  }

  private followPointer(map: MapLibreMap): void {
    map.on('mousemove', (event) => {
      const placeId = this.placeIdAt(map, event);
      const editor = this.editorAt(placeId);
      this.highlight.hovered.set(editor);
      this.showName(map, map.isMoving() ? undefined : placeId);
      map.getCanvas().style.cursor = placeId ? 'pointer' : '';
    });
    map.on('mouseout', () => {
      this.highlight.hovered.set(undefined);
      this.pointedAt.set(undefined);
    });
    // Tapping does the same on touch screens, where there is no pointing.
    map.on('click', (event) => {
      const placeId = this.placeIdAt(map, event);
      const place = this.places().find(({ id }) => id === placeId);
      if (place) this.highlight.open(place, this.editorAt(placeId));
      else this.highlight.stepBack();
    });
    map.on('move', () => this.findDot(map));
    map.on('movestart', ({ originalEvent }) => {
      this.pointedAt.set(undefined);
      // Only the visitor's own moves come from an event. Without them the map would still be far out,
      // so it goes back there even if they looked around a little.
      const cameCloser = this.beforeNote && this.beforeNote.zoom < SINGLE_ZOOM;
      if (originalEvent && !cameCloser) this.beforeNote = undefined;
    });
  }

  /** Only for a mouse: a finger would cover the name, and a tap chooses the place anyway. */
  private showName(map: MapLibreMap, placeId: string | undefined): void {
    const place = this.places().find(({ id }) => id === placeId);
    if (!place || isTouch()) return this.pointedAt.set(undefined);
    if (placeId === this.pointedAt()?.placeId) return;
    const { x, y } = map.project(nearCenter(map, place));
    this.pointedAt.set({ placeId: place.id, x, y });
  }

  protected freeWidthNow(): number {
    this.dot();
    return this.freeWidth();
  }

  private findDot(map: MapLibreMap): void {
    const place = this.highlight.opened()?.place;
    if (!place && !this.dot()) return;
    this.dot.set(place && map.project(nearCenter(map, place)));
  }

  private goToChosen(map: MapLibreMap): void {
    const trail = this.highlight.find(this.highlight.selected());
    const opened = this.highlight.opened();
    if (opened) this.goToPlace(map, opened.place, trail);
    else this.goTo(map, trail);
  }

  /** Flies to a place. If the map is already close to a single edit, it only makes room if need be. */
  private goToPlace(map: MapLibreMap, place: Place, trail: Trail | undefined): void {
    const center = nearCenter(map, place);
    const { x, y } = map.project(center);
    const free = this.freeWidth();
    const height = map.getContainer().clientHeight;
    const layout = noteLayout();
    const view = { center: map.getCenter(), zoom: map.getZoom() };
    // The end of a flight can be off by a hair.
    if (!trail && view.zoom > SINGLE_ZOOM - 0.01) {
      const left = layout === 'beside' ? Math.min(0, x - NOTE_RIGHT - CLEAR_PIXELS) : 0;
      const down = layout === 'below' ? Math.max(0, y - height * STRIP + CLEAR_PIXELS) : 0;
      if (!left && !down) return;
      this.beforeNote ??= view;
      map.panBy([left, down], { duration: this.motion.on() ? FADE_MS : 0 });
      return;
    }

    this.beforeNote = trail ? undefined : (this.beforeNote ?? view);
    const zoom = trail ? zoomInTrail(trail, free) : SINGLE_ZOOM;
    // The dot comes to the middle of what the note leaves free.
    const right = layout === 'beside' ? NOTE_RIGHT / 2 : 0;
    const down = layout === 'below' ? height * (STRIP * IN_STRIP - 0.5) : 0;
    const isNear = x >= 0 && x <= free && y >= 0 && y <= height;
    const isShort = isNear && trail !== undefined;
    const duration = this.motion.on() ? (isShort ? HOP_MS : FLIGHT_MS) : 0;
    map.flyTo({ center, zoom, offset: [right, down], duration });
  }

  private moveBack(map: MapLibreMap): void {
    if (!this.beforeNote) return;
    const isFar = Math.abs(map.getZoom() - this.beforeNote.zoom) > 1;
    const duration = this.motion.on() ? (isFar ? FLIGHT_MS : FADE_MS) : 0;
    map.flyTo({ ...this.beforeNote, duration });
    this.beforeNote = undefined;
  }

  /** Flies to a trail or back to the world, or jumps there with motion off. */
  private goTo(map: MapLibreMap, trail: Trail | undefined): void {
    this.beforeNote = undefined;
    const duration = this.motion.on() ? FLIGHT_MS : 0;
    if (trail) {
      const padding = paddingFor(map);
      map.fitBounds(toBounds(trail), { padding, maxZoom: MAX_TRAIL_ZOOM, duration });
    } else {
      map.flyTo({ ...worldView(map, this.freeWidth()), duration });
    }
  }

  /** Also without a map: the list and the sentence still show what is lit. */
  private highlightWhenIdle(map: MapLibreMap | undefined, destroyRef: DestroyRef): void {
    const element = this.container().nativeElement;
    // Not mouse movement: browsers can report it for a mouse that lies still, and pointing at a
    // trail comes before the automatic highlight anyway.
    const touches = ['mousedown', 'touchstart', 'wheel', 'keydown'];

    merge(this.looks, ...touches.map((name) => fromEvent(element, name, { passive: true })))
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
      .subscribe(() => {
        // Nothing else lights up while somebody reads a note.
        if (!this.highlight.opened()) this.highlight.automatic.set(this.nextToHighlight(map));
      });
  }

  private nextToHighlight(map: MapLibreMap | undefined): string | undefined {
    const candidates = this.turns().filter(
      (editor) => !map || isOnScreen(this.highlight.find(editor), map, this.freeWidth()),
    );
    const current = candidates.findIndex((editor) => editor === this.lastAutomatic);
    this.lastAutomatic = candidates[(current + 1) % candidates.length];
    return this.lastAutomatic;
  }

  /** The nearest dot within reach. */
  private placeIdAt(map: MapLibreMap, { point: { x, y } }: MapMouseEvent): string | undefined {
    if (!this.map()) return undefined;
    const reach = isTouch() ? REACH.touch : REACH.mouse;
    const dots = map.queryRenderedFeatures(
      [
        [x - reach, y - reach],
        [x + reach, y + reach],
      ],
      { layers: [DOTS] },
    );
    const ids = new Set(dots.map(({ properties }) => properties['placeId'] as string));
    const [nearest] = this.places()
      .filter(({ id }) => ids.has(id))
      .map((place) => {
        const dot = map.project(nearCenter(map, place));
        return { id: place.id, distance: Math.hypot(dot.x - x, dot.y - y) };
      })
      .sort((a, b) => a.distance - b.distance);
    return nearest?.id;
  }

  private editorAt(placeId: string | undefined): string | undefined {
    // The last trail through a place is the one that gives it its colour.
    return this.trails()
      .filter(({ stops }) => stops.some(({ place }) => place.id === placeId))
      .at(-1)?.editor;
  }
}

function isTouch(): boolean {
  return matchMedia('(pointer: coarse)').matches;
}

/** The world repeats itself to the side. This is the copy of the place that is closest to the middle. */
function nearCenter(map: MapLibreMap, { longitude, latitude }: Place): [number, number] {
  return [longitude + 360 * Math.round((map.getCenter().lng - longitude) / 360), latitude];
}

/** The dots of one that the other does not have. */
function missingFrom(old: Dots, dots: Dots): Dots['features'] {
  const ids = new Set(old.features.map(({ properties }) => properties.placeId));
  return dots.features.filter(({ properties }) => !ids.has(properties.placeId));
}

/**
 * Puts an element on top of the map until its animation in styles.scss ends. Browsers can animate
 * that without drawing the whole map again for every step.
 */
function addAnimated(map: MapLibreMap, at: Position, className: string): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  element.ariaHidden = 'true';
  const marker = new Marker({ element }).setLngLat([at[0], at[1]]).addTo(map);
  element.addEventListener('animationend', () => marker.remove());
  return element;
}

function zoomInTrail(trail: Trail, freeWidth: number): number {
  const { min, max } = HOP_ZOOM;
  const pixels = Math.min(HOP_PIXELS, freeWidth / 3);
  return Math.min(max, Math.max(min, zoomForHops(trail, pixels, WORLD_PIXELS)));
}

/** As far out as needed to see every continent, but not twice. Phones show only a part. */
function worldView(map: MapLibreMap, width: number) {
  const { west, east, latitude } = WORLD;
  const zoom = Math.max(1, Math.log2((width * 360) / (east - west) / WORLD_PIXELS));
  return {
    center: [(west + east) / 2, latitude] as [number, number],
    zoom,
    padding: listPadding(map, width),
  };
}

function listPadding(map: MapLibreMap, freeWidth: number): PaddingOptions {
  return { top: 0, bottom: 0, left: 0, right: map.getContainer().clientWidth - freeWidth };
}

/** Keeps the dots of a trail clear of the edges, and of the caption at the bottom. */
function paddingFor(map: MapLibreMap): PaddingOptions {
  const { clientWidth, clientHeight } = map.getContainer();
  const top = Math.min(110, clientHeight * 0.15);
  const side = Math.min(80, clientWidth * 0.15);
  return { top, bottom: Math.min(180, clientHeight * 0.45), left: side, right: side };
}

function isOnScreen(trail: Trail | undefined, map: MapLibreMap, width: number): boolean {
  const { clientHeight } = map.getContainer();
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
  toValue = (size: ExpressionSpecification | number) => size,
): ExpressionSpecification {
  const stops = Array.from({ length: MAX_ZOOM + 1 }, (_, zoom) => {
    const pixels = WORLD_PIXELS * 2 ** zoom;
    const separate = ['min', max, ['*', ['get', 'gap'], pixels * perPixel]];
    const together = ['*', max, ['-', 1, ['*', ['get', 'span'], pixels / ONE_LIGHT_PIXELS]]];
    const size = ['case', ['has', 'gap'], ['max', min, separate, together], otherwise];
    return [zoom, toValue(size as ExpressionSpecification)];
  });
  return ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as ExpressionSpecification;
}

function addLayers(map: MapLibreMap): void {
  map.addSource(DOTS, { type: 'geojson', data: toDots([], []) });
  for (const light of LIGHTS) {
    // By default the map leaves out points of a line, which gives the curves corners.
    map.addSource(light, { type: 'geojson', data: toLight(), tolerance: 0 });
    map.addLayer({
      id: `${light}-line`,
      type: 'line',
      source: light,
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': bySpace(0.03, 0.5, 0.8, 0.8, withStrength),
        'line-width': bySpace(0.05, 0.6, 1.4),
        'line-opacity': 0,
      },
    });
    map.addLayer({
      id: `${light}-glow`,
      type: 'circle',
      source: light,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': bySpace(0.75, 7, 18),
        'circle-color': bySpace(0.03, 0.3, 0.7, 0.7, withStrength),
        // Fades from the centre to the edge, which makes a soft glow.
        'circle-blur': 1,
        'circle-opacity': 0,
      },
    });
  }
  map.addLayer({
    id: DOTS,
    type: 'circle',
    source: DOTS,
    // Trail places are drawn after single edits, and the highlighted trail last of all.
    layout: { 'circle-sort-key': ['case', ['get', 'highlighted'], 2, ['has', 'color'], 1, 0] },
    paint: {
      'circle-color': ['case', ['has', 'color'], ['get', 'color'], SINGLE_EDIT_COLOR],
      'circle-radius': bySpace(0.3, 2, 6, [
        'case',
        ['has', 'color'],
        TRAIL_DOT.radius,
        SINGLE_DOT.radius,
      ]),
      // The highlighted trail stays as strong as it can be.
      'circle-blur': [
        'case',
        ['get', 'highlighted'],
        0,
        ['has', 'color'],
        TRAIL_DOT.blur,
        SINGLE_DOT.blur,
      ],
      'circle-opacity': [
        'case',
        ['get', 'highlighted'],
        1,
        ['get', 'dimmed'],
        ['case', ['has', 'color'], TRAIL_DOT.behind, SINGLE_DOT.behind],
        ['case', ['has', 'color'], TRAIL_DOT.normal, SINGLE_DOT.normal],
      ],
    },
  });
  // The bright centre that turns the dots of the highlighted trail into lights.
  for (const light of LIGHTS) {
    map.addLayer({
      id: `${light}-cores`,
      type: 'circle',
      source: light,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': bySpace(0.12, 0.9, 2.4),
        'circle-color': '#fffaf0',
        'circle-opacity': 0,
      },
    });
  }
}

/**
 * Turns a light up or down. Its opacity is one number for the whole layer, which the graphics card
 * applies. An opacity per place would have to be worked out again for every step of a fade.
 */
function setBrightness(map: MapLibreMap, light: Light, brightness: 0 | 1, duration: number): void {
  for (const [part, property] of [
    ['line', 'line-opacity'],
    ['glow', 'circle-opacity'],
    ['cores', 'circle-opacity'],
  ] as const) {
    map.setPaintProperty(`${light}-${part}`, `${property}-transition`, { duration, delay: 0 });
    map.setPaintProperty(`${light}-${part}`, property, brightness);
  }
}

/** The colour of the trail, as see-through as this. */
function withStrength(strength: ExpressionSpecification | number): ExpressionSpecification {
  const color = ['to-rgba', ['to-color', ['get', 'color']]];
  const [red, green, blue] = [0, 1, 2].map((part) => ['at', part, color]);
  return ['rgba', red, green, blue, strength] as ExpressionSpecification;
}
