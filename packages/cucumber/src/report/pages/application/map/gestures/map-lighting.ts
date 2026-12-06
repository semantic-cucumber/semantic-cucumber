import { badgeSizeOf, badgesOf, beforeNameOf, causesOriginOf, halfwayAlong, hopsTakenOf, isFlowTold, stepsShownOf, type ChosenRoute, type PanelFlowStep } from '../panel/panel-reading';
import { originOf, type OriginShown } from '../panel/event-panel-reading';
import type { MapElement, MapEntry, MapFacts, MapChain } from './map-facts';

/** What the lighting writes of the view the page shows: the steps' badges, who starts what is lit. */
export interface LitView {
  badges?: { readonly of: string; readonly text: string }[];
  origin?: OriginShown | null;
}

interface StepShown {
  readonly element: Element | null;
  readonly of: string;
  readonly number: number;
}

const SVG = 'http://www.w3.org/2000/svg';

/**
 * The map's drawing lit as the reader looks at it: the arrows, routes and services a path takes, its steps numbered,
 * who starts it named on its first service. The drawing is Node's: only its marks change.
 */
export class MapLighting {
  constructor(
    private readonly facts: MapFacts,
    readonly map: SVGSVGElement | null,
    private readonly canvas: HTMLElement | null,
    private readonly shown: LitView,
  ) {}

  /** What the page knows of an element of the map, by the id it is drawn with: never read off its drawing. */
  elementOf(drawnElement: Element): MapElement {
    return this.facts.elements[drawnElement.getAttribute('data-element') ?? '']!;
  }

  drawnOf(id: string | undefined): Element | null {
    return id === undefined || this.map === null ? null : this.map.querySelector(`[data-element="${id}"]`);
  }

  all(selector: string): Element[] {
    return this.map === null ? [] : Array.from(this.map.querySelectorAll(selector));
  }

  /** Every arrow an event's proof leaves to its name only is drawn dotted, a call nobody played or measured too. */
  markProofs(): void {
    this.all('.edge').forEach((edge) => {
      const shown = this.elementOf(edge) as Extract<MapElement, { kind: 'edge' }>;
      const proven = shown.to === undefined ? undefined : this.facts.proofs[shown.key];
      if (proven && proven.level === 'name') edge.classList.add('unproven');
    });
    this.all('.call').forEach((call) => {
      const told = this.facts.calls[(this.elementOf(call) as Extract<MapElement, { kind: 'call' }>).index];
      if (told && told.proof && told.proof.level === 'unplayed') call.classList.add('unproven');
      if (told && told.proof && told.proof.level === 'unmeasured') call.classList.add('unmeasured');
    });
  }

  focus(): void {
    this.map?.classList.add('focus');
  }

  unfocus(): void {
    this.map?.classList.remove('focus');
  }

  highlight(chain: MapChain, clicked: Element | null): void {
    if (!this.map) return;
    this.focus();
    this.clearPath();
    this.all('.call').forEach((call) => call.classList.remove('path'));
    this.lightTakenRoutes([], [], 'path');
    const taken = this.hopsTaken(chain, clicked);
    const services = [chain.route[0]];
    taken.forEach((hop) => services.push(hop.fromService, hop.toService));
    this.all('.edge').forEach((arrow) => arrow.classList.toggle('path', chain.loose ? this.onHop(chain, arrow) : taken.some((hop) => this.isHop(hop, arrow))));
    this.all('.node').forEach((node) => {
      const name = (this.elementOf(node) as Extract<MapElement, { kind: 'node' }>).service;
      node.classList.toggle('path', services.indexOf(name) >= 0);
      node.classList.toggle('origin', chain.route[0] === name);
    });
    this.lightTrunks();
  }

  onHop(chain: MapChain, arrow: Element): boolean {
    const ends = this.elementOf(arrow) as Extract<MapElement, { kind: 'edge' }>;
    const { from, to, event } = ends;
    if (!to) return chain.loose && chain.route[0] === from && chain.eventId === event;
    return chain.hops.some((hop) => hop.fromService === from && hop.toService === to && hop.eventId === event);
  }

  private isHop(hop: { fromService: string; toService: string; eventId: string }, arrow: Element): boolean {
    const ends = this.elementOf(arrow) as Extract<MapElement, { kind: 'edge' }>;
    return hop.fromService === ends.from && hop.toService === ends.to && hop.eventId === ends.event;
  }

  private hopsTaken(chain: MapChain, clicked: Element | null) {
    const shown = clicked && clicked.classList.contains('edge') ? (this.elementOf(clicked) as Extract<MapElement, { kind: 'edge' }>) : null;
    return hopsTakenOf(chain, shown && { fromService: shown.from, toService: shown.to!, eventId: shown.event });
  }

  highlightCall(index: number, entry: MapEntry | undefined, chosen: ChosenRoute | null): void {
    if (!this.map) return;
    this.focus();
    this.clearPath();
    const flow = (this.facts.calls[index]!.flow || []) as readonly PanelFlowStep[];
    const steps = stepsShownOf(flow, entry as Parameters<typeof stepsShownOf>[1], chosen);
    const taken = steps.map((step) => String(flow[step]!.arrow)).concat([String(entry ? entry.call : index)]);
    const events = steps.map((step) => flow[step]!.event).filter(Boolean) as { fromService: string; toService: string; eventId: string }[];
    this.lightTakenRoutes(flow, steps, 'path');
    // The numbers are those of the flow the panel lists: without that list, they would point at nothing.
    this.numberSteps(isFlowTold(this.facts.calls[index]!) ? inFlowOrder(steps).map((at, rank) => this.stepOnMap(flow[at]!, rank + 1)) : []);
    const first = this.drawnOf(this.facts.index.calls[entry ? entry.call! : index]);
    const services: string[] = [];
    // The events the flow leads to are lit with its calls: the same chain, carried another way.
    this.all('.edge').forEach((edge) => {
      const ends = this.elementOf(edge) as Extract<MapElement, { kind: 'edge' }>;
      const on = events.some((event) => ends.from === event.fromService && ends.to === event.toService && ends.event === event.eventId);
      edge.classList.toggle('path', on);
      if (on) services.push(ends.from, ends.to!);
    });
    this.all('.call').forEach((call) => {
      const ends = this.elementOf(call) as Extract<MapElement, { kind: 'call' }>;
      const on = taken.indexOf(String(ends.index)) >= 0;
      call.classList.toggle('path', on);
      if (on) services.push(...([ends.from, ends.to].concat(ends.candidates || []) as string[]));
    });
    this.all('.node').forEach((node) => {
      const name = (this.elementOf(node) as Extract<MapElement, { kind: 'node' }>).service;
      node.classList.toggle('path', services.indexOf(name) >= 0);
      node.classList.toggle('origin', !!first && name === (this.elementOf(first) as Extract<MapElement, { kind: 'call' }>).from);
    });
    this.lightTrunks();
  }

  /** An event arrow no scenario takes still stands out, between its two services. */
  highlightEdge(arrow: Element): void {
    if (!this.map) return;
    this.focus();
    this.clearPath();
    this.unlight();
    arrow.classList.add('path');
    const ends = this.elementOf(arrow) as Extract<MapElement, { kind: 'edge' }>;
    this.all('.node').forEach((node) => {
      const name = (this.elementOf(node) as Extract<MapElement, { kind: 'node' }>).service;
      node.classList.toggle('path', name === ends.from || name === ends.to);
    });
    this.lightTrunks();
  }

  /** The paths that lead to an event arrow lit with it, each step numbered as the panel lists it. */
  lightCauses(arrow: Element): void {
    const paths = this.facts.causes[(this.elementOf(arrow) as Extract<MapElement, { kind: 'edge' }>).key];
    if (!paths) return;
    const steps = paths.reduce<PanelFlowStep[]>((all, path) => all.concat(path), []);
    const numbered: StepShown[] = [];
    this.lightTakenRoutes(
      steps,
      steps.map((_, at) => at),
      'path',
    );
    paths.forEach((path) => {
      path.forEach((step, at) => {
        const shown = this.stepOnMap(step, at + 1);
        if (!shown.element) return;
        shown.element.classList.add('path');
        // A route is lit with its arrow.
        const call = !step.event && this.drawnOf(this.facts.index.calls[step.arrow!]);
        if (call) call.classList.add('path');
        const ends = this.elementOf(shown.element) as { from?: string; to?: string };
        [ends.from, ends.to].forEach((name) => {
          const node = name && this.drawnOf(this.facts.index.nodes[name]);
          if (node) node.classList.add('path');
        });
        numbered.push(shown);
      });
    });
    this.numberSteps(numbered);
    this.lightTrunks();
  }

  /** Who starts what leads to an event arrow: the actor of the first call of its path, on the service that makes it. */
  causesOrigin(arrow: Element): MapEntry | null | undefined {
    return causesOriginOf(
      this.facts.causes[(this.elementOf(arrow) as Extract<MapElement, { kind: 'edge' }>).key] as Parameters<typeof causesOriginOf>[0],
      (call: number) => this.facts.calls[call]!.scenarios || [],
    ) as MapEntry | null | undefined;
  }

  /** A service's arrows in and out, it as their origin. */
  highlightService(name: string, lit: readonly Element[]): void {
    this.focus();
    this.clearPath();
    this.unlight();
    const services = [name];
    lit.forEach((arrow) => {
      arrow.classList.add('path');
      const ends = this.elementOf(arrow) as { from: string; to: string };
      services.push(ends.from, ends.to);
    });
    this.all('.node').forEach((node) => {
      const service = (this.elementOf(node) as Extract<MapElement, { kind: 'node' }>).service;
      node.classList.toggle('path', services.indexOf(service) >= 0);
      node.classList.toggle('origin', service === name);
    });
    this.lightTrunks();
  }

  /** A trunk's branches, each to its receiver. */
  highlightBranches(from: string, branches: readonly Element[]): void {
    this.focus();
    this.clearPath();
    branches.forEach((edge) => edge.classList.add('path'));
    const services = [from].concat(branches.map((edge) => (this.elementOf(edge) as Extract<MapElement, { kind: 'edge' }>).to!));
    this.all('.node').forEach((node) =>
      node.classList.toggle('path', services.indexOf((this.elementOf(node) as Extract<MapElement, { kind: 'node' }>).service) >= 0),
    );
    this.lightTrunks();
  }

  /** An arrow that ends on one service, from outside or from an unknown caller. */
  highlightArrowTo(arrow: Element): void {
    this.focus();
    this.clearPath();
    arrow.classList.add('path');
    const to = (this.elementOf(arrow) as { to: string }).to;
    this.all('.node').forEach((node) => node.classList.toggle('path', (this.elementOf(node) as Extract<MapElement, { kind: 'node' }>).service === to));
  }

  unlight(): void {
    this.lightTakenRoutes([], [], 'path');
    this.clearPath();
    this.all('.edge, .call, .incoming, .uncalled, .trunk, .node').forEach((element) => element.classList.remove('path', 'origin'));
  }

  clearPath(): void {
    this.numberSteps([]);
  }

  /** Where a step of a flow stands on the map: its event arrow, the name of its route beside its arrow, or its call arrow. */
  private stepOnMap(step: PanelFlowStep, number: number): StepShown {
    if (step.event) {
      const key = `${step.event.fromService}|${step.event.eventId}|${step.event.toService}`;
      return { element: this.drawnOf(this.facts.index.edges[key]), of: `edge:${key}`, number };
    }
    const line = this.drawnOf(this.facts.index.routes[`${step.arrow}|${step.route}`]);
    if (line && !line.classList.contains('beyond')) return { element: line, of: `route:${step.arrow}|${step.route}`, number };
    return { element: this.drawnOf(this.facts.index.calls[step.arrow!]), of: `call:${step.arrow}`, number };
  }

  /** Each numbered step's badge, halfway along its arrow: at the heads, where arrows pile up, numbers would hide each other. */
  private numberSteps(numbered: readonly StepShown[]): void {
    const map = this.map!;
    const old = map.querySelector('.step-badges');
    if (old) old.parentNode!.removeChild(old);
    this.shown.badges = [];
    const drawn = numbered.filter((shown) => shown.element);
    const badges = badgesOf(drawn.map((shown) => ({ of: shown.of, number: shown.number })));
    if (badges.length === 0) return;
    const layer = svgElement('g', { class: 'step-badges' });
    const unit = this.screenUnit();
    badges.forEach((placed) => {
      const element = drawn.filter((shown) => shown.of === placed.of)[0]!.element!;
      const onName = element.classList.contains('route');
      const size = badgeSizeOf(placed.numbers, onName, unit);
      const at = onName ? beforeNameOf(nameAt(element), size.width) : halfwayAlong(hitLineOf(element));
      if (!at) return;
      const badge = svgElement('g', { class: 'step-badge', 'data-of': placed.of });
      badge.appendChild(
        svgElement('rect', { x: at.x - size.width / 2, y: at.y - size.height / 2, width: size.width, height: size.height, rx: size.height / 2 }),
      );
      const label = svgElement('text', { x: at.x, y: at.y + 4 * size.scale, 'font-size': 11 * size.scale });
      label.textContent = size.text;
      label.setAttribute('data-shown', `badges.${this.shown.badges!.length}.text`);
      this.shown.badges!.push({ of: placed.of, text: size.text });
      badge.appendChild(label);
      layer.appendChild(badge);
    });
    map.appendChild(layer);
  }

  /** A badge keeps its size on screen: the map is drawn smaller than its layout, and its numbers would shrink with it. */
  private screenUnit(): number {
    const map = this.map!;
    const drawn = map.getBoundingClientRect().width;
    const laid = map.viewBox && map.viewBox.baseVal ? map.viewBox.baseVal.width : 0;
    return drawn > 0 && laid > 0 ? laid / drawn : 1;
  }

  /** A trunk is lit with any of its branches: its name is theirs. */
  lightTrunks(): void {
    this.all('.trunk').forEach((trunk) => {
      const lit = (this.elementOf(trunk) as Extract<MapElement, { kind: 'trunk' }>).edges.some((id) => this.drawnOf(id)!.classList.contains('path'));
      trunk.classList.toggle('path', lit);
    });
  }

  /** The routes a flow takes, lit beside their arrows; a lit route past the room takes the place of one that is not. */
  lightTakenRoutes(flow: readonly PanelFlowStep[], steps: readonly number[], litClass: string): void {
    const taken: Record<string, string[]> = {};
    steps.forEach((at) => {
      const step = flow[at]!;
      if (step.event) return;
      (taken[step.arrow!] = taken[step.arrow!] || []).push(step.route!);
    });
    this.all('.routes').forEach((group) => {
      group.querySelectorAll('.route').forEach((line) => {
        const named = this.elementOf(line) as Extract<MapElement, { kind: 'route' }>;
        const routes = taken[named.call];
        line.classList.toggle(litClass, !!routes && routes.indexOf(named.route) >= 0);
      });
      showLitRoutes(group, litClass);
    });
  }

  /**
   * Who starts the chain is a label on the top edge of its first service, laid out on the map's own coordinates:
   * anything drawn above the box, an arrow's end among them, would cover it.
   */
  drawOrigin(entry: MapEntry | null | undefined): void {
    const old = this.canvas && this.canvas.querySelector('.origin-actor');
    if (old) old.parentNode!.removeChild(old);
    this.shown.origin = null;
    if (!entry) return;
    const node = this.facts.map.nodes[entry.chain ? entry.chain.route[0]! : this.facts.calls[entry.call!]!.caller];
    const said = this.canvas ? originOf(entry.scenario, node, this.facts.map, this.facts.words) : null;
    if (!said) return;
    this.shown.origin = said;
    const origin = document.createElement('div');
    origin.className = 'origin-actor';
    origin.style.left = `${said.left}%`;
    origin.style.top = `${said.top}%`;
    origin.setAttribute('data-kind', said.kind);
    origin.innerHTML = this.facts.icons[said.icon]!;
    const text = document.createElement('span');
    text.className = 'origin-text';
    text.appendChild(spanOf('origin-name', 'origin.name', said.name));
    if (said.label !== null) text.appendChild(spanOf('origin-kind', 'origin.label', said.label));
    origin.appendChild(text);
    this.canvas!.appendChild(origin);
  }
}

/** The steps lit are numbered along the flow, from 1: their places in the whole list would start a path at 4. */
function inFlowOrder(steps: readonly number[]): number[] {
  return steps.slice().sort((a, b) => a - b);
}

function spanOf(className: string, path: string, text: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('data-shown', path);
  span.textContent = text;
  return span;
}

function svgElement(name: string, attributes: Readonly<Record<string, string | number>>): SVGElement {
  const element = document.createElementNS(SVG, name) as SVGElement;
  Object.keys(attributes).forEach((attribute) => element.setAttribute(attribute, String(attributes[attribute])));
  return element;
}

/** A route's badge stands just before its name, which its arrow's other routes stand under. */
function nameAt(line: Element): { x: number; y: number } {
  const name = line.querySelector('text')!;
  return { x: Number(name.getAttribute('x')), y: Number(name.getAttribute('y')) };
}

/** The part of an arrow that is its own: its hit line, where it parts from the others. */
function hitLineOf(element: Element): string {
  const line = element.querySelector('path.hit') || element.querySelector('path');
  return line ? line.getAttribute('d') || '' : '';
}

/** A lit route past the room takes the place of the last one shown that is not lit: what a path lights stays named. */
function showLitRoutes(group: Element, litClass: string): void {
  const lines = Array.from(group.querySelectorAll('.route'));
  const room = Number(group.getAttribute('data-room'));
  let shown = lines.slice(0, room);
  const lit = lines.slice(room).filter((line) => line.classList.contains(litClass));
  for (let at = shown.length - 1; at >= 0 && lit.length > 0 && shown.length + lit.length > room; at--) {
    if (!shown[at]!.classList.contains(litClass)) shown.splice(at, 1);
  }
  shown = shown.concat(lit.slice(0, room - shown.length));
  const top = Number(group.getAttribute('data-top'));
  const step = Number(group.getAttribute('data-step'));
  lines.forEach((line) => {
    const slot = shown.indexOf(line);
    line.classList.toggle('beyond', slot < 0);
    if (slot >= 0) line.querySelector('text')!.setAttribute('y', String(top + slot * step));
  });
}
