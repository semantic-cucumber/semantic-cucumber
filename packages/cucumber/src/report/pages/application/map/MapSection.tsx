import { Fragment } from 'preact';
import { useMemo, useRef } from 'preact/hooks';
import type { ApplicationMapBoard, ApplicationMapScreen, LegendItem } from './application-map-screen-view';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { FlagLists, MapPanelContent } from './panel/MapPanel';
import { joinedTexts, MarkOf, type PanelGestures } from './panel/MapPanelParts';
import { mapDataTranslated, type MapData } from './map-texts';
import type { MapFacts } from './gestures/map-facts';
import type { MapGestures, MapScreenState, ShownMapView } from './gestures/map-gestures';
import { useMapGestures, type MapRefs } from './gestures/use-map-gestures';

/** What the map of an application is drawn from: its section as Node worked it out, what its gestures read, its drawing. */
export interface MapSectionView {
  readonly screen: ApplicationMapScreen;
  readonly data: MapData | null;
  /** The drawing, given to Node only: in the page, it is written once, where the browser reads it back. */
  readonly drawing?: string;
}

/** The drawing as the page holds it, read once: written by Node, the map's gestures only mark it. */
function drawingOf(view: MapSectionView): string {
  return view.drawing ?? (typeof document === 'undefined' ? '' : (document.getElementById('amapCanvas')?.innerHTML ?? ''));
}

/** The drawing a key entry explains, as the map draws it. */
const LEGEND_MARKS: Readonly<Record<string, string>> = { edge: '', unmeasuredCall: 'unmeasured-call', neverCalled: 'never-called', unmeasured: 'grey' };

/**
 * The map of an application's exchanges, on its home: beside it, what a clicked arrow carried and the
 * scenarios that take it, one shown, its chain or flow drawn on the map; its Box, from the report of
 * its service, embedded and served with the application's links, opens over the whole page.
 */
export function MapSection({ view }: { readonly view: MapSectionView }) {
  const { translate } = usePageContext();
  const { screen } = view;
  const head = (
    <>
      <div class="app-section-head">
        <h2 {...shownAt('head.title')}>{translate(screen.head.title)}</h2>
      </div>
      <p class="amap-intro" {...shownAt('head.note head.clicks')}>
        {translate(screen.head.note)}
        <br />
        {translate(screen.head.clicks)}
      </p>
    </>
  );
  if (screen.board === null || view.data === null)
    return (
      <section class="app-section" id="exchanges">
        {head}
        <p class="map-empty" {...shownAt('empty')}>
          {translate(screen.empty ?? '')}
        </p>
      </section>
    );
  return <MapBoard view={view} board={screen.board} head={head} />;
}

function MapBoard({ view, board, head }: { readonly view: MapSectionView; readonly board: ApplicationMapBoard; readonly head: preact.ComponentChildren }) {
  const { translate } = usePageContext();
  const drawing = useMemo(() => drawingOf(view), []);
  const facts = useMemo(() => mapDataTranslated(view.data!, translate) as unknown as MapFacts, []);
  const shown = useRef<ShownMapView>({ ...view.screen, board: { ...view.screen.board } } as unknown as ShownMapView);
  const refs: MapRefs = {
    board: useRef(null),
    viewport: useRef(null),
    canvas: useRef(null),
    panel: useRef(null),
    routeList: useRef(null),
    frame: useRef(null),
    closer: useRef(null),
    section: useRef(null),
  };
  const { state, gestures: made } = useMapGestures(facts, shown.current, refs);
  const gestures = (): MapGestures => made.current!;
  const panelGestures: PanelGestures = {
    openBox: () => gestures().openBox(),
    select: (id) => gestures().select(id),
    filter: (text) => gestures().filter(text),
    othersToggled: (open) => gestures().othersToggled(open),
    pickRoute: (at) => gestures().pickRoute(at),
    follow: (id) => gestures().follow(id),
    lookAtHole: (index) => gestures().lookAtHole(index),
    showDifference: (difference) => gestures().showDifference(difference),
  };
  const holes =
    state.holesButton === null
      ? board.holes === null
        ? null
        : { text: translate(board.holes.count), said: translate(board.holes.said), hidden: false }
      : state.holesButton;
  const bar = board.kinds !== null || holes !== null || board.flags !== null;
  return (
    <>
      <section class="app-section" id="exchanges" ref={refs.section}>
        {head}
        <div class={`amap${state.sided ? ' amap-sided' : ''}${state.full ? ' amap-full' : ''}`} id="amapBoard" data-showing={state.showing} ref={refs.board}>
          <div class="amap-main">
            {bar ? (
              <div class="amap-bar">
                {board.kinds === null ? null : (
                  <div class="amap-kinds" role="group" aria-label={translate(board.kinds.label)}>
                    {board.kinds.choices.map((choice, index) => (
                      <button
                        type="button"
                        data-kind={choice.kind}
                        aria-pressed={choice.kind === state.showing ? 'true' : 'false'}
                        {...shownAt(`board.kinds.choices.${index}.label`)}
                        onClick={() => gestures().chooseKind(choice.kind)}
                      >
                        {translate(choice.label)}
                      </button>
                    ))}
                  </div>
                )}
                {holes === null ? null : (
                  <button
                    type="button"
                    class="amap-holes-button"
                    id="amapHolesButton"
                    aria-pressed={state.holesPressed ? 'true' : 'false'}
                    aria-label={holes.said}
                    title={holes.said}
                    {...shownAt('board.holes.count')}
                    data-shown-title="board.holes.said"
                    hidden={holes.hidden}
                    onClick={() => gestures().toggleHoles()}
                  >
                    {holes.text}
                  </button>
                )}
                {board.flags === null ? null : (
                  <button
                    type="button"
                    class="amap-flags-button"
                    id="amapFlagsButton"
                    aria-pressed={state.flagsPressed ? 'true' : 'false'}
                    aria-label={translate(board.flags.said)}
                    title={translate(board.flags.said)}
                    {...shownAt('board.flags.count')}
                    data-shown-title="board.flags.said"
                    hidden={state.flagsHidden}
                    onClick={() => gestures().toggleFlags()}
                  >
                    {`⚠ ${board.flags.count}`}
                  </button>
                )}
              </div>
            ) : null}
            <div class="map-wrap amap-map" ref={refs.viewport}>
              <div class="amap-canvas" id="amapCanvas" ref={refs.canvas} dangerouslySetInnerHTML={{ __html: drawing }} />
              <MapZoom board={board} state={state} onLegend={() => gestures().showLegend(!gestures().isLegendShown())} />
              <div class="map-legend" id="amapLegend" hidden={!state.legendShown}>
                {board.legend.map((item, index) => (
                  <LegendEntry item={item} index={index} />
                ))}
              </div>
              <RouteListed state={state} listRef={refs.routeList} gestures={gestures} />
            </div>
            {board.flags === null ? null : (
              <div id="amapFlags" hidden>
                <FlagLists lists={board.flagLists} />
              </div>
            )}
          </div>
          <aside class="amap-side">
            <button
              type="button"
              class="amap-side-close"
              aria-label={translate(board.close)}
              title={translate(board.close)}
              data-shown-title="board.close"
              onClick={() => gestures().fold()}
            >
              ✕
            </button>
            <div class="amap-arrow" id="amapArrow" hidden={state.panel.hidden} ref={refs.panel}>
              {state.panel.content === null ? null : (
                // Each panel told anew is drawn anew, as the page wrote it whole: a fold the reader opened closes again.
                <Fragment key={state.panel.generation}>
                  <MapPanelContent content={state.panel.content} flagLists={board.flagLists} gestures={panelGestures} />
                </Fragment>
              )}
            </div>
          </aside>
        </div>
      </section>
      <MapStage board={board} state={state} refs={refs} gestures={gestures} />
    </>
  );
}

function LegendEntry({ item, index }: { readonly item: LegendItem; readonly index: number }) {
  const { translate } = usePageContext();
  const mark = LEGEND_MARKS[item.mark] ?? item.mark;
  return (
    <span {...(item.kind === undefined ? {} : { 'data-kind': item.kind })} {...shownAt(`board.legend.${index}.text`)}>
      <i class={mark === '' ? undefined : mark}></i>
      {translate(item.text)}
    </span>
  );
}

function MapZoom({ board, state, onLegend }: { readonly board: ApplicationMapBoard; readonly state: MapScreenState; readonly onLegend: () => void }) {
  const { translate } = usePageContext();
  const { zoom } = board;
  return (
    <div class="amap-zoom">
      <button
        type="button"
        id="amapLegendButton"
        aria-pressed={state.legendShown ? 'true' : 'false'}
        aria-controls="amapLegend"
        {...shownAt('board.zoom.legend')}
        onClick={onLegend}
      >
        {translate(zoom.legend)}
      </button>
      <button type="button" data-zoom="in" aria-label={translate(zoom.zoomIn)} title={translate(zoom.zoomIn)} data-shown-title="board.zoom.zoomIn">
        +
      </button>
      <button type="button" data-zoom="out" aria-label={translate(zoom.zoomOut)} title={translate(zoom.zoomOut)} data-shown-title="board.zoom.zoomOut">
        −
      </button>
      <button type="button" data-zoom="fit" {...shownAt('board.zoom.fit')}>
        {translate(zoom.fit)}
      </button>
      <button type="button" data-zoom="full" aria-pressed={state.full ? 'true' : 'false'} {...shownAt(state.full ? 'board.zoom.leave' : 'board.zoom.full')}>
        {translate(state.full ? zoom.leave : zoom.full)}
      </button>
    </div>
  );
}

/** Every route of a busy arrow, whole and at reading size whatever the zoom, picked as its name on the map would be. */
function RouteListed({
  state,
  listRef,
  gestures,
}: {
  readonly state: MapScreenState;
  readonly listRef: MapRefs['routeList'];
  readonly gestures: () => MapGestures;
}) {
  const said = state.routes.said;
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const buttons = Array.from(listRef.current!.querySelectorAll('button'));
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[Math.max(0, Math.min(buttons.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))];
    if (next) next.focus();
  };
  return (
    <div
      class="amap-routes"
      id="amapRoutes"
      role="dialog"
      hidden={state.routes.hidden}
      {...(said === null ? {} : { 'aria-label': said.title })}
      ref={listRef}
      onKeyDown={onKey}
    >
      {said === null ? null : (
        <>
          <h4 {...shownAt('routes.title')}>{said.title}</h4>
          <ul>
            {said.routes.map((route, at) => (
              <li>
                <button
                  type="button"
                  class={route.lit ? 'lit' : undefined}
                  data-route={route.route}
                  {...shownAt(`routes.routes.${at}.route`)}
                  onClick={() => gestures().pickListedRoute(route.route)}
                >
                  {route.route}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** The Box of a scenario over the whole page, the arrow it was reached from above it. */
function MapStage({
  board,
  state,
  refs,
  gestures,
}: {
  readonly board: ApplicationMapBoard;
  readonly state: MapScreenState;
  readonly refs: MapRefs;
  readonly gestures: () => MapGestures;
}) {
  const { translate } = usePageContext();
  const { stage } = board;
  const head = state.box.head;
  const status = head?.status ?? null;
  return (
    <div
      class={`amap-stage${state.box.open ? ' open' : ''}`}
      id="amapStage"
      role="dialog"
      aria-modal="true"
      aria-labelledby="amapTitle"
      aria-hidden={state.box.open ? 'false' : 'true'}
    >
      <div class="amap-stage-bar">
        <div class="amap-stage-head">
          <div class="amap-from" id="amapFrom" {...(head === null ? {} : shownAt('box.from'))}>
            {head?.from}
          </div>
          <div class="amap-title" id="amapTitle">
            {head === null ? null : (
              <>
                <MarkOf mark={head.mark} path="box.mark" />
                <h2 {...shownAt('box.title')}>{head.title}</h2>
              </>
            )}
          </div>
          <div class="amap-where" id="amapWhere" {...(head === null ? {} : shownAt(`box.service${status === null ? '' : ' box.status.text'}`))}>
            {head === null
              ? null
              : joinedTexts([
                  `${head.service} · `,
                  <code {...shownAt('box.address')}>{head.address}</code>,
                  ...(status === null ? [] : [' · ', status.failed ? <b class="amap-failed">{status.text}</b> : status.text]),
                  ...(head.open === null
                    ? []
                    : [
                        ' · ',
                        <a href={head.open.href} {...shownAt('box.open.text')}>
                          {head.open.text}
                        </a>,
                      ]),
                ])}
          </div>
        </div>
        <div class="amap-steps">
          <button
            type="button"
            class="amap-step"
            id="amapPrevious"
            aria-label={translate(stage.previous)}
            title={translate(stage.previous)}
            data-shown-title="board.stage.previous"
            disabled={state.box.first}
            onClick={() => gestures().step(-1)}
          >
            ←
          </button>
          <span class="amap-place" id="amapPlace" {...(head === null ? {} : shownAt('box.place'))}>
            {head?.place}
          </span>
          <button
            type="button"
            class="amap-step"
            id="amapNext"
            aria-label={translate(stage.next)}
            title={translate(stage.next)}
            data-shown-title="board.stage.next"
            disabled={state.box.last}
            onClick={() => gestures().step(1)}
          >
            →
          </button>
        </div>
        <button
          type="button"
          class="amap-close"
          id="amapClose"
          aria-label={translate(stage.close)}
          title={translate(stage.close)}
          data-shown-title="board.stage.close"
          ref={refs.closer}
          onClick={() => gestures().closeBox()}
        >
          ✕
        </button>
      </div>
      <p class="amap-key" {...shownAt('board.stage.note')}>
        <strong {...shownAt('board.stage.key')}>{translate(stage.key)}</strong>
        {` ${translate(stage.note)}`}
      </p>
      <iframe class="amap-frame" id="amapFrame" title={translate(stage.frame)} data-shown-title="board.stage.frame" ref={refs.frame}></iframe>
    </div>
  );
}
