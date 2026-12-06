import { arrowScenariosOf, callPanelOf, pickedSamplesRoute, type ArrowScenarios } from '../panel/call-panel-reading';
import { boxHeadOf, busyRoutesOf, holeCountsOf, holesButtonOf, holesPanelOf, servicePanelOf, type BoxHead, type BoxReached, type HolesButton, type LinkGroupKey, type RouteList } from '../panel/service-panel-reading';
import { eventPanelOf, linkShownOf, trunkPanelOf, type LinkedElement } from '../panel/event-panel-reading';
import { type ChosenRoute } from '../panel/panel-reading';
import type { PanelContent } from '../panel/MapPanel';
import type { MapElement, MapEntry, MapFacts } from './map-facts';
import type { LitView, MapLighting } from './map-lighting';
import type { MapViewport } from './map-viewport';

export type MapNature = 'all' | 'http' | 'event';

/** What the components draw of the map's state, beside its drawing. */
export interface MapScreenState {
  readonly panel: { readonly generation: number; readonly content: PanelContent | null; readonly hidden: boolean };
  readonly routes: { readonly said: RouteList | null; readonly hidden: boolean };
  readonly box: { readonly head: BoxHead | null; readonly open: boolean; readonly first: boolean; readonly last: boolean };
  readonly holesButton: HolesButton | null;
  readonly holesPressed: boolean;
  readonly flagsHidden: boolean;
  readonly flagsPressed: boolean;
  readonly showing: MapNature;
  readonly sided: boolean;
  readonly legendShown: boolean;
  readonly full: boolean;
}

/** The view the page shows of the map, as the guard reads it: Node's, then what each gesture tells. */
export type ShownMapView = LitView & Record<string, unknown> & { board?: Record<string, unknown> | null };

export const FIRST_STATE: MapScreenState = {
  panel: { generation: 0, content: null, hidden: true },
  routes: { said: null, hidden: true },
  box: { head: null, open: false, first: false, last: false },
  holesButton: null,
  holesPressed: false,
  flagsHidden: false,
  flagsPressed: false,
  showing: 'all',
  sided: false,
  legendShown: false,
  full: false,
};

/** The elements of the page the gestures move, beyond what the components draw. */
export interface MapPlaces {
  readonly panel: () => HTMLElement;
  readonly routeList: () => HTMLElement;
  readonly frame: () => HTMLIFrameElement;
  readonly closer: () => HTMLElement;
}

type Edge = Extract<MapElement, { kind: 'edge' }>;
type Call = Extract<MapElement, { kind: 'call' }>;

/**
 * What the reader does with the map: an arrow, a route, a service or a hole clicked, the scenarios of an arrow, the
 * Box of one, the nature shown. Each gesture lights the drawing, then hands the components what they show.
 */
export class MapGestures {
  private state: MapScreenState = FIRST_STATE;
  private readonly all: MapEntry[] = [];
  private arrowShown: Element | null = null;
  private entries: MapEntry[] = [];
  private current: string | null = null;
  private callView: number | null = null;
  private chosenRoute: ChosenRoute | null = null;
  private filterText = '';
  private othersOpen = false;
  /** The route of the call shown whose requests are told: null until one is picked, -1 once folded. */
  private samplesRoute: number | null = null;
  /** The service whose links alone stand out, clicked on the map. */
  private serviceShown: string | null = null;
  private flagsShown = false;
  private holesShown = false;
  private routeListOf: number | null = null;

  constructor(
    private readonly facts: MapFacts,
    private readonly lighting: MapLighting,
    private readonly viewport: MapViewport | null,
    private readonly places: MapPlaces,
    readonly shown: ShownMapView,
    private readonly publish: (state: MapScreenState) => void,
  ) {
    facts.chains.forEach((chain) =>
      chain.scenarios.forEach((scenario) => this.all.push({ chain, scenario, id: `${scenario.service}|${scenario.address}|${chain.eventId}` })),
    );
  }

  private change(changed: Partial<MapScreenState>): void {
    this.state = { ...this.state, ...changed };
    this.publish(this.state);
  }

  private get marks() {
    return Object.fromEntries(Object.entries(this.facts.services).map(([name, service]) => [name, service.mark]));
  }

  private get W() {
    return this.facts.words;
  }

  private elementOf(drawn: Element): MapElement {
    return this.lighting.elementOf(drawn);
  }

  private drawnOf(id: string | undefined): Element | null {
    return this.lighting.drawnOf(id);
  }

  /** The scenarios of the caller that made an HTTP arrow's calls. */
  private callEntries(index: number): MapEntry[] {
    return this.facts.calls[index]!.scenarios.map((scenario) => ({ scenario, call: index, id: `${scenario.service}|${scenario.address}|call${index}` }));
  }

  /** The arrows of the flow a call starts, the clicked one first, each once. */
  private flowArrows(index: number): number[] {
    const arrows = [index];
    (this.facts.calls[index]!.flow || []).forEach((step) => {
      if (!('event' in step) && arrows.indexOf(step.arrow) < 0) arrows.push(step.arrow);
    });
    return arrows;
  }

  private flowEntries(index: number): MapEntry[] {
    return this.flowArrows(index).reduce<MapEntry[]>((found, arrow) => found.concat(this.callEntries(arrow)), []);
  }

  private entryOf(id: string | null): MapEntry | undefined {
    return this.entries.filter((entry) => entry.id === id)[0];
  }

  private isEdgeShown(): boolean {
    return this.arrowShown !== null && this.arrowShown.classList.contains('edge');
  }

  private scenariosShown(): ArrowScenarios {
    const said = arrowScenariosOf(
      this.entries as Parameters<typeof arrowScenariosOf>[0],
      { current: this.current, filter: this.filterText, othersOpen: this.othersOpen, edge: this.isEdgeShown() },
      { calls: this.facts.calls, marks: this.marks },
      this.W,
    );
    this.shown.scenarios = said;
    return said;
  }

  private tellPanel(): void {
    if (this.arrowShown === null) return;
    const entry = this.entryOf(this.current);
    if (this.isEdgeShown()) this.tell(this.arrowShown);
    else this.tellCall(this.callView!, entry);
  }

  private light(): void {
    const entry = this.entryOf(this.current);
    if (entry && entry.chain) this.lighting.highlight(entry.chain, this.arrowShown);
    else if (this.callView !== null) this.lighting.highlightCall(this.callView, entry, this.chosenRoute);
    else if (this.arrowShown !== null) this.lighting.highlightEdge(this.arrowShown);
    const traced = this.callView === null && this.isEdgeShown();
    if (traced) this.lighting.lightCauses(this.arrowShown!);
    const origin = traced ? this.lighting.causesOrigin(this.arrowShown!) : undefined;
    this.lighting.drawOrigin(origin === undefined ? entry : origin);
  }

  select(id: string | null): void {
    this.current = id;
    this.light();
    this.tellPanel();
  }

  private showContent(content: PanelContent): void {
    this.change({ panel: { generation: this.state.panel.generation + 1, content, hidden: this.state.panel.hidden } });
    this.showPanel();
  }

  /** What the arrow carried, from both ends: two suites, two fixtures, their difference is the contract drift. */
  private tell(arrow: Element): void {
    const ends = this.elementOf(arrow) as Edge;
    const panel = this.places.panel();
    const told = panel.querySelector('.amap-receivers');
    const sameArrow = !panel.hidden && !!told && told.getAttribute('data-arrow') === ends.key;
    const opened = sameArrow
      ? Array.from(panel.querySelectorAll('.amap-receiver[open]')).map((receiver) => Number(receiver.getAttribute('data-receiver')))
      : null;
    const said = eventPanelOf(ends, this.facts as unknown as Parameters<typeof eventPanelOf>[1], opened, this.W);
    this.shown.arrow = { event: said };
    this.showContent({ kind: 'event', said, scenarios: this.scenariosShown() });
  }

  private tellCall(index: number, entry: MapEntry | undefined): void {
    const said = callPanelOf(
      this.facts.calls[index]!,
      { entry: (entry as Parameters<typeof callPanelOf>[1]['entry']) || null, chosen: this.chosenRoute, samplesRoute: this.samplesRoute },
      this.W,
    );
    this.shown.arrow = { call: said };
    this.showContent({ kind: 'call', said, scenarios: this.scenariosShown(), samples: 0 });
  }

  /** Picked again, a route folds its calls. */
  pickRoute(at: number): void {
    const call = this.facts.calls[this.callView!]!;
    this.samplesRoute = pickedSamplesRoute(call.routes, this.samplesRoute, at);
    const said = callPanelOf(
      call,
      { entry: (this.entryOf(this.current) as Parameters<typeof callPanelOf>[1]['entry']) || null, chosen: this.chosenRoute, samplesRoute: this.samplesRoute },
      this.W,
    );
    this.shown.arrow = { call: said };
    const content = this.state.panel.content as Extract<PanelContent, { kind: 'call' }>;
    this.change({ panel: { ...this.state.panel, content: { ...content, said, samples: content.samples + 1 } } });
  }

  filter(text: string): void {
    this.filterText = text;
    const content = this.state.panel.content as Extract<PanelContent, { kind: 'event' | 'call' }>;
    this.change({ panel: { ...this.state.panel, content: { ...content, scenarios: this.scenariosShown() } } });
  }

  othersToggled(open: boolean): void {
    this.othersOpen = open;
  }

  /** Back to the map as it was: no arrow shown, none lit. */
  fold(): void {
    this.arrowShown = null;
    this.serviceShown = null;
    this.flagsShown = false;
    this.holesShown = false;
    this.entries = [];
    this.current = null;
    this.callView = null;
    this.chosenRoute = null;
    this.samplesRoute = null;
    if (this.lighting.map) {
      this.lighting.unlight();
      this.lighting.unfocus();
    }
    this.lighting.drawOrigin(undefined);
    const sided = this.state.sided;
    this.change({ flagsPressed: false, holesPressed: false, panel: { ...this.state.panel, hidden: true }, sided: false });
    if (sided) {
      // The frame widens back: a map nobody moved fits it again, one moved by the reader stays where they left it.
      if (this.viewport && !this.viewport.moved) {
        this.viewport.glide();
        this.viewport.fit();
      }
    }
  }

  /** The side panel opens with what was clicked: the map gives it room, kept at its scale, the lit path brought into view. */
  private showPanel(): void {
    if (this.state.panel.hidden) this.change({ panel: { ...this.state.panel, hidden: false } });
    if (this.state.sided) return;
    this.change({ sided: true });
    this.viewport?.keepPathInView(this.arrowShown);
  }

  private look(arrow: Element | null, found: MapEntry[], first: MapEntry | undefined): void {
    this.arrowShown = arrow;
    this.entries = found;
    this.samplesRoute = null;
    this.filterText = '';
    this.othersOpen = false;
    this.select(first ? first.id : null);
  }

  /** An event arrow shows the first scenario of the chain it starts, or else of the first chain it is on. */
  lookAtEvent(arrow: Element): void {
    this.callView = null;
    this.chosenRoute = null;
    const ends = this.elementOf(arrow) as Edge;
    const starts = this.all.filter((entry) => entry.chain!.route[0] === ends.from && entry.chain!.eventId === ends.event)[0];
    const taking = this.all.filter((entry) => this.lighting.onHop(entry.chain!, arrow));
    this.look(arrow, taking, starts || taking[0]);
  }

  lookAtCall(index: number): void {
    this.chosenRoute = null;
    this.callView = index;
    const found = this.flowEntries(index);
    this.look(this.drawnOf(this.facts.index.calls[index]), found, found[0]);
  }

  /** A route named beside its arrow shows the first scenario that called it, its flow alone lit; clicked again, the map folds. */
  lookAtRoute(arrow: number, route: string): void {
    if (this.chosenRoute !== null && this.chosenRoute.arrow === arrow && this.chosenRoute.route === route) return this.fold();
    this.chosenRoute = { arrow, route };
    if (this.callView === null || this.flowArrows(this.callView).indexOf(arrow) < 0) this.callView = arrow;
    const found = this.callEntries(arrow).filter((entry) => entry.scenario.routes!.indexOf(route) >= 0);
    this.look(this.drawnOf(this.facts.index.calls[this.callView]), found, found[0]);
  }

  /** What the map cannot draw, in the panel on demand; asked again, the panel folds. */
  toggleFlags(): void {
    const shown = this.flagsShown;
    this.fold();
    if (shown) return;
    this.flagsShown = true;
    this.change({ flagsPressed: true });
    this.showContent({ kind: 'flags' });
  }

  /** What no test plays yet, in the panel on demand, each hole one click from its arrow. */
  toggleHoles(): void {
    const shown = this.holesShown;
    this.fold();
    if (shown) return;
    this.tellHoles(null);
  }

  /** The list stays in the panel: a hole clicked lights its arrow and is marked, the next one is a click away. */
  private tellHoles(chosen: number | null): void {
    this.holesShown = true;
    this.change({ holesPressed: true });
    const said = holesPanelOf(this.facts.holes, this.state.showing, chosen, this.facts);
    this.shown.holes = said;
    this.showContent({ kind: 'holes', said });
  }

  private shownNature(nature: string): boolean {
    const showing = this.state.showing;
    return showing === 'all' || showing === nature;
  }

  /** The button counts the holes of the nature shown, and hides with none; the routes nothing draws are HTTP's. */
  private countHoles(): void {
    const facts = this.facts;
    const changed: Partial<MapScreenState> = {};
    if (this.shown.board && this.shown.board['holes'] !== null && this.shown.board['holes'] !== undefined) {
      const said = holesButtonOf(holeCountsOf(facts.holes, this.state.showing), {
        count: facts.holesCount,
        countOf: facts.holesCountOf,
        said: facts.holesSaid,
      });
      this.shown.board = { ...this.shown.board, holes: { count: said.text, said: said.said } };
      Object.assign(changed, { holesButton: said });
    }
    if (this.shown.board && this.shown.board['flags'] !== null && this.shown.board['flags'] !== undefined)
      Object.assign(changed, { flagsHidden: !this.shownNature('http') });
    this.change(changed);
  }

  private holeAt(index: number) {
    return this.facts.holes.reduce<(typeof this.facts.holes)[number]['holes'][number][]>((all, group) => all.concat(group.holes), [])[index]!;
  }

  lookAtHole(index: number): void {
    const hole = this.holeAt(index);
    const call = this.facts.elements[this.facts.index.calls[hole.call!] ?? ''] as Call | undefined;
    if (hole.kind === 'unreceivedEvent') this.lookAtEvent(this.drawnOf(this.facts.index.loose[`${hole.from}|${hole.event}`])!);
    else if (hole.kind === 'uncalledRoute') this.lookAtUncalled(this.drawnOf(this.facts.index.uncalled[hole.uncalled!])!);
    else if (call && call.routes.length > 0) this.lookAtRoute(hole.call!, hole.route!);
    else this.lookAtCall(hole.call!);
    this.tellHoles(index);
    this.viewport?.glideTo(this.arrowOfHole(hole));
  }

  private arrowOfHole(hole: ReturnType<MapGestures['holeAt']>): Element | null {
    if (hole.kind === 'unreceivedEvent') return this.drawnOf(this.facts.index.loose[`${hole.from}|${hole.event}`]);
    if (hole.kind === 'uncalledRoute') return this.drawnOf(this.facts.index.uncalled[hole.uncalled!]);
    return this.drawnOf(this.facts.index.routes[`${hole.call}|${hole.route}`]) || this.drawnOf(this.facts.index.calls[hole.call!]);
  }

  /** An arrow from an unknown caller: the routes its service plays for a service that no service of the application calls. */
  lookAtUncalled(arrow: Element): void {
    this.fold();
    const told = this.facts.uncalled[(this.elementOf(arrow) as Extract<MapElement, { kind: 'uncalled' }>).index]!;
    this.lighting.highlightArrowTo(arrow);
    this.shown.arrow = { uncalled: told };
    this.showContent({ kind: 'uncalled', told });
  }

  /** An arrow from outside: the events its receiver gets that no service of the application emits, and from whom. */
  lookAtIncoming(arrow: Element): void {
    this.fold();
    const told = this.facts.incoming[(this.elementOf(arrow) as Extract<MapElement, { kind: 'incoming' }>).index]!;
    this.lighting.highlightArrowTo(arrow);
    this.shown.arrow = { incoming: told };
    this.showContent({ kind: 'incoming', told });
  }

  /** A trunk clicked: the event's branches, each to its receiver with its own reliability, one click from its panel. */
  lookAtTrunk(trunk: Element): void {
    this.fold();
    const shared = this.elementOf(trunk) as Extract<MapElement, { kind: 'trunk' }>;
    const branches = shared.branches.map((id) => this.drawnOf(id)!);
    this.lighting.highlightBranches(shared.from, branches);
    const said = trunkPanelOf(
      shared,
      branches.map((edge) => linkShownOf(this.elementOf(edge) as LinkedElement, true, this.facts, this.W)),
      this.W,
    );
    this.shown.arrow = { trunk: said };
    this.showContent({ kind: 'trunk', said, ids: branches.map((edge) => edge.getAttribute('data-element') ?? '') });
  }

  /**
   * A service clicked: its arrows in and out stand out, the map kept where it is; the panel lists them, each one click
   * from its own panel. Clicked again, the map is whole again.
   */
  lookAtService(name: string): void {
    if (this.serviceShown === name) return this.fold();
    this.fold();
    this.serviceShown = name;
    const links = (this.facts.elements[this.facts.index.nodes[name]!] as Extract<MapElement, { kind: 'node' }>).links;
    const drawn = {
      emits: links.emits.map((id) => this.drawnOf(id)!),
      receives: links.receives.map((id) => this.drawnOf(id)!),
      calls: links.calls.map((id) => this.drawnOf(id)!),
      calledBy: links.calledBy.map((id) => this.drawnOf(id)!),
    };
    this.lighting.highlightService(name, drawn.emits.concat(drawn.receives, drawn.calls, drawn.calledBy));
    const linkOf = (outgoing: boolean) => (arrow: Element) => linkShownOf(this.elementOf(arrow) as LinkedElement, outgoing, this.facts, this.W);
    const said = servicePanelOf(
      name,
      {
        emits: drawn.emits.map(linkOf(true)),
        receives: drawn.receives.map(linkOf(false)),
        calls: drawn.calls.map(linkOf(true)),
        calledBy: drawn.calledBy.map(linkOf(false)),
      },
      this.W,
    );
    this.shown.service = said;
    const ids = Object.fromEntries(
      (Object.keys(drawn) as LinkGroupKey[]).map((key) => [key, drawn[key].map((arrow) => arrow.getAttribute('data-element') ?? '')]),
    ) as Record<LinkGroupKey, string[]>;
    this.showContent({ kind: 'service', said, ids });
  }

  /** A link of a panel followed: the arrow it stands for, as if clicked on the map. */
  follow(id: string): void {
    const linked = this.facts.elements[id];
    if (linked && linked.kind === 'incoming') return this.lookAtIncoming(this.drawnOf(id)!);
    if (linked) return linked.kind === 'edge' ? this.lookAtEvent(this.drawnOf(id)!) : this.lookAtCall((linked as Call).index);
  }

  /** A difference clicked: its lines brought into view on both sides, a long message hides them below the fold. */
  showDifference(difference: HTMLElement): void {
    const path = difference.getAttribute('data-path');
    difference
      .closest('.amap-receiver')!
      .querySelectorAll('.amap-payloads > div')
      .forEach((side) => {
        const line = Array.from(side.querySelectorAll('.differs')).filter((marked) => marked.getAttribute('data-path') === path)[0];
        if (line) line.scrollIntoView({ block: 'nearest' });
      });
  }

  /** The Box of the shown scenario, over the whole page; the address keeps it, so a link opens it again. */
  openBox(): void {
    const entry = this.entryOf(this.current);
    if (!entry) return;
    const scenario = entry.scenario;
    const service = this.facts.services[scenario.service]!;
    const at = this.entries.indexOf(entry);
    const said = boxHeadOf(scenario, service, this.reachedOf(), { at, total: this.entries.length }, this.W);
    this.shown.box = said;
    this.places.frame().src = service.frame + encodeURIComponent(scenario.address);
    this.change({ box: { head: said, open: true, first: at === 0, last: at === this.entries.length - 1 } });
    history.replaceState(null, '', `#scenario=${encodeURIComponent(entry.id)}`);
    document.body.classList.add('amap-boxed');
    this.places.closer().focus();
  }

  /** Over the Box, the arrow it was reached from: the map is out of sight. */
  private reachedOf(): BoxReached {
    if (this.arrowShown === null) return null;
    const ends = this.elementOf(this.arrowShown);
    if (ends.kind === 'edge') return { kind: 'edge', from: ends.from, ...(ends.to === undefined ? {} : { to: ends.to }), event: ends.event };
    return { kind: 'call', title: this.facts.calls[this.callView!]!.title, route: this.chosenRoute === null ? null : this.chosenRoute.route };
  }

  /** The scenarios of the arrow, one after the other, without going back to the map. */
  step(by: number): void {
    const at = this.entries.indexOf(this.entryOf(this.current)!) + by;
    if (at < 0 || at >= this.entries.length) return;
    this.select(this.entries[at]!.id);
    this.openBox();
  }

  isBoxOpen(): boolean {
    return this.state.box.open;
  }

  closeBox(): void {
    if (!this.state.box.open) return;
    this.change({ box: { ...this.state.box, open: false } });
    document.body.classList.remove('amap-boxed');
    history.replaceState(null, '', location.pathname + location.search);
    const opener = this.places.panel().querySelector<HTMLElement>('.amap-open');
    if (opener) opener.focus();
  }

  /** The map and its side panel over the whole window, what they show kept; the address does not keep it. */
  setFull(on: boolean): void {
    document.body.classList.toggle('amap-full-page', on);
    this.change({ full: on });
    this.viewport?.setFull(on);
  }

  isFull(): boolean {
    return this.state.full;
  }

  showLegend(on: boolean): void {
    this.change({ legendShown: on });
  }

  isLegendShown(): boolean {
    return this.state.legendShown;
  }

  isRouteListShown(): boolean {
    return this.routeListOf !== null;
  }

  /** Every route of a busy arrow, whole and at reading size whatever the zoom, picked as its name on the map would be. */
  toggleRouteList(more: Element): void {
    const call = (this.elementOf(more) as Extract<MapElement, { kind: 'more' }>).call;
    const same = this.routeListOf === call;
    this.closeRouteList();
    if (!same) this.openRouteList(more, call);
  }

  private openRouteList(more: Element, call: number): void {
    const arrow = this.facts.elements[this.facts.index.calls[call]!] as Call;
    const said = busyRoutesOf(
      arrow,
      arrow.routes
        .map((id) => this.drawnOf(id)!)
        .map((line) => ({ route: (this.elementOf(line) as Extract<MapElement, { kind: 'route' }>).route, lit: line.classList.contains('path') })),
    );
    this.shown.routes = said;
    this.routeListOf = call;
    this.change({ routes: { said, hidden: false } });
    this.viewport?.placeRouteList(this.places.routeList(), more);
  }

  closeRouteList(): void {
    if (!this.isRouteListShown()) return;
    const list = this.places.routeList();
    const from = list.contains(document.activeElement) && this.drawnOf((this.facts.elements[this.facts.index.calls[this.routeListOf!]!] as Call).more);
    this.routeListOf = null;
    this.change({ routes: { ...this.state.routes, hidden: true } });
    if (from) (from as HTMLElement).focus();
  }

  /** A route of the busy arrow's list picked: as its name on the map. */
  pickListedRoute(route: string): void {
    const call = this.routeListOf!;
    this.closeRouteList();
    this.lookAtRoute(call, route);
  }

  /** Escape puts away the last thing opened. */
  escape(): void {
    if (this.isRouteListShown()) return this.closeRouteList();
    if (this.state.box.open) return this.closeBox();
    if (!this.places.panel().hidden || this.flagsShown || this.holesShown) return this.fold();
    if (this.isLegendShown()) return this.showLegend(false);
    if (this.isFull()) this.setFull(false);
  }

  isPanelShown(): boolean {
    return !this.places.panel().hidden;
  }

  private kindOf(element: Element): string {
    return element.classList.contains('call') || element.classList.contains('route') ? 'http' : 'event';
  }

  /** The links of one nature only (calls over HTTP, or events), the layout unchanged: the eye keeps its marks. */
  showKind(kind: MapNature): void {
    this.change({ showing: kind });
    if (this.arrowShown && kind !== 'all' && this.kindOf(this.arrowShown) !== kind) this.fold();
    const listing = this.holesShown;
    if (this.flagsShown && !this.shownNature('http')) this.fold();
    this.countHoles();
    if (listing) {
      this.fold();
      if (!(this.state.holesButton?.hidden ?? false)) this.tellHoles(null);
    }
  }

  /**
   * The nature the reader last chose, kept per browser for this map, a convenience: without storage, the map shows them
   * all.
   */
  restoreKind(): void {
    if (this.shown.board?.['kinds'] === null || this.shown.board?.['kinds'] === undefined) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(kindKey());
    } catch {
      stored = null;
    }
    if (stored === 'http' || stored === 'event') this.showKind(stored);
  }

  chooseKind(kind: MapNature): void {
    this.showKind(kind);
    try {
      localStorage.setItem(kindKey(), kind);
    } catch {
      // Without storage, the choice lasts as long as the page.
    }
  }

  /** Arrived from an arrow of the map (#event=…), on the first chain it is on; or on a scenario's Box (#scenario=…). */
  arrive(asked: URLSearchParams, exchanges: () => Element | null): void {
    const edgeOf = (chain: MapEntry['chain']) => this.lighting.map && this.drawnOf(this.facts.index.emitted[`${chain!.route[0]}|${chain!.eventId}`]);
    if (asked.has('scenario')) {
      const address = asked.get('scenario')!;
      const call = /\|call(\d+)$/.exec(address);
      const chainEntry = this.all.filter((entry) => entry.id === address)[0];
      if (call && this.facts.calls[Number(call[1])]) this.lookAtCall(Number(call[1]));
      else if (chainEntry && edgeOf(chainEntry.chain)) this.lookAtEvent(edgeOf(chainEntry.chain)!);
      if (this.entryOf(address)) {
        this.select(address);
        this.openBox();
      }
    } else if (asked.has('event')) {
      const chain = this.facts.chains.filter((candidate) => candidate.events.indexOf(asked.get('event')!) >= 0)[0];
      const arrow = this.lighting.map && this.drawnOf(this.facts.index.events[asked.get('event')!]);
      if (chain && arrow) {
        this.lookAtEvent(arrow);
        exchanges()?.scrollIntoView();
      }
    }
  }
}

function kindKey(): string {
  return `amap-kind:${location.pathname}`;
}
