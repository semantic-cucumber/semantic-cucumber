import type { RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { MapFacts, MapElement } from './map-facts';
import { FIRST_STATE, MapGestures, type MapScreenState, type ShownMapView } from './map-gestures';
import { MapLighting } from './map-lighting';
import { MapViewport } from './map-viewport';

/** The elements of the map's section its gestures reach, once drawn. */
export interface MapRefs {
  readonly board: RefObject<HTMLDivElement | null>;
  readonly viewport: RefObject<HTMLDivElement | null>;
  readonly canvas: RefObject<HTMLDivElement | null>;
  readonly panel: RefObject<HTMLDivElement | null>;
  readonly routeList: RefObject<HTMLDivElement | null>;
  readonly frame: RefObject<HTMLIFrameElement | null>;
  readonly closer: RefObject<HTMLButtonElement | null>;
  readonly section: RefObject<HTMLElement | null>;
}

// The drawing says its arrows are buttons (`role="button"`): Enter and Space press them, as a click does.
function whenPressed(element: Element, press: (byKey: boolean) => void): void {
  element.addEventListener('click', () => press(false));
  element.addEventListener('keydown', (event) => {
    const key = (event as KeyboardEvent).key;
    if (key !== 'Enter' && key !== ' ') return;
    event.preventDefault();
    press(true);
  });
}

/** The arrows, routes and services of the drawing, each clicked to tell what it carries. */
function listenToDrawing(lighting: MapLighting, gestures: MapGestures): void {
  const on = (selector: string, gesture: (element: Element) => void) => lighting.all(selector).forEach((element) => whenPressed(element, () => gesture(element)));
  on('.route', (line) => {
    const named = lighting.elementOf(line) as Extract<MapElement, { kind: 'route' }>;
    gestures.lookAtRoute(named.call, named.route);
  });
  on('.call', (arrow) => gestures.lookAtCall((lighting.elementOf(arrow) as Extract<MapElement, { kind: 'call' }>).index));
  lighting.all('.routes-more').forEach((more) =>
    whenPressed(more, (byKey) => {
      gestures.toggleRouteList(more);
      if (byKey) document.querySelector<HTMLElement>('#amapRoutes button')?.focus();
    }),
  );
  on('.edge', (arrow) => gestures.lookAtEvent(arrow));
  on('.node', (node) => gestures.lookAtService((lighting.elementOf(node) as Extract<MapElement, { kind: 'node' }>).service));
  on('.incoming', (arrow) => gestures.lookAtIncoming(arrow));
  on('.trunk', (trunk) => gestures.lookAtTrunk(trunk));
  on('.uncalled', (arrow) => gestures.lookAtUncalled(arrow));
}

/**
 * The map's gestures, made once its section is drawn: the drawing listened to, the frame moved, the keys of the page
 * read; what they show handed back to the components, which draw it at once.
 */
export function useMapGestures(
  facts: MapFacts | null,
  shown: ShownMapView,
  refs: MapRefs,
): { readonly state: MapScreenState; readonly gestures: RefObject<MapGestures | null> } {
  const [state, setState] = useState<MapScreenState>(FIRST_STATE);
  const made = useRef<MapGestures | null>(null);
  useLayoutEffect(() => {
    const board = refs.board.current;
    if (facts === null || board === null) return;
    const canvas = refs.canvas.current!;
    const map = canvas.querySelector<SVGSVGElement>('.map');
    const lighting = new MapLighting(facts, map, canvas, shown);
    let gestures: MapGestures | null = null;
    const viewport = new MapViewport(
      () => gestures!.isFull(),
      refs.viewport.current!,
      canvas,
      map,
      () => gestures!.closeRouteList(),
    );
    gestures = new MapGestures(
      facts,
      lighting,
      viewport,
      { panel: () => refs.panel.current!, routeList: () => refs.routeList.current!, frame: () => refs.frame.current!, closer: () => refs.closer.current! },
      shown,
      setState,
    );
    made.current = gestures;
    (board as HTMLElement & { shownView?: unknown }).shownView = shown;
    const live = gestures;
    if (map) {
      lighting.markProofs();
      listenToDrawing(lighting, live);
    }
    const stopFrame = viewport.listen((zoom) => {
      if (zoom === 'full') live.setFull(!live.isFull());
      else if (zoom === 'fit') viewport.fit();
      else viewport.zoom(zoom === 'in' ? 'in' : 'out');
    });
    // A click on the bare map puts away what was shown, as the close button does.
    const onBareMap = (event: MouseEvent) => {
      if (
        live.isPanelShown() &&
        !(event.target as Element).closest(
          '.edge, .call, .route, .routes-more, .node, .incoming, .uncalled, .trunk, .origin-actor, .amap-zoom, .map-legend, .amap-routes',
        )
      )
        live.fold();
    };
    refs.viewport.current!.addEventListener('click', onBareMap);
    // Anywhere else, the list goes: its line more toggles it on its own click.
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest('#amapRoutes, .routes-more')) live.closeRouteList();
    };
    document.addEventListener('pointerdown', onPointerDown);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return live.escape();
      if (!live.isBoxOpen()) return;
      if (event.key === 'ArrowLeft') live.step(-1);
      if (event.key === 'ArrowRight') live.step(1);
    };
    document.addEventListener('keydown', onKey);
    viewport.fit();
    // The reader's arrival is a gesture of its own: taken after the screens are, the page drawn at once again.
    queueMicrotask(() => {
      live.arrive(new URLSearchParams(location.hash.slice(1)), () => refs.section.current);
      live.restoreKind();
    });
    return () => {
      stopFrame();
      refs.viewport.current?.removeEventListener('click', onBareMap);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  return { state, gestures: made };
}
