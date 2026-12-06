import type { CallScenarioGlimpse } from './call-panel-reading';

/** A step of a flow as the page's script reads it: a call on an arrow and its route, or an event; how deep it is. */
export interface PanelFlowStep {
  readonly arrow?: number;
  readonly route?: string;
  readonly event?: { readonly fromService: string; readonly toService: string; readonly eventId: string };
  readonly depth: number;
}

/** A scenario that made an HTTP arrow's calls, as the panel shows it: the arrow it is on, the routes it called. */
export interface CallEntry {
  readonly call: number;
  readonly scenario: { readonly routes: readonly string[] };
}

/** The route the reader picked beside an arrow. */
export interface ChosenRoute {
  readonly arrow: number;
  readonly route: string;
}

/** How a line of a flow reads: numbered by its place, lit and numbered by its rank among the lit, or dimmed. */
export type FlowLineMark = { readonly numbered: number } | { readonly lit: number } | 'dim';

export interface ArrowEnds {
  readonly fromService: string;
  readonly toService: string;
  readonly eventId: string;
}

/** A chain of events as the page's script reads it: its hops, and the tree they form from its first. */
export interface PanelChain {
  readonly hops: readonly ArrowEnds[];
  readonly tree: readonly HopBranch[];
}

export interface HopBranch {
  readonly hop: number;
  readonly onward: readonly HopBranch[];
}

/** A step put on the map: the element it stands on, by its key, and its number. */
export interface NumberedStep {
  readonly of: string;
  readonly number: number;
}

/** A scenario of an arrow's list, as the filter reads it. */
export interface ListedScenario {
  readonly scenario: { readonly title: string; readonly service: string };
  readonly chain?: { readonly events: readonly string[] };
}

export function stepsUnder(flow: readonly PanelFlowStep[], arrow: number, routes: readonly string[]): number[] {
  const taken: number[] = [];
  flow.forEach((step, index) => {
    if (String(step.arrow) !== String(arrow) || routes.indexOf(step.route ?? '') < 0 || taken.indexOf(index) >= 0) return;
    taken.push(index);
    for (let next = index + 1; next < flow.length && flow[next]!.depth > step.depth; next++) taken.push(next);
  });
  return taken;
}

export function stepsShownOf(flow: readonly PanelFlowStep[], entry: CallEntry | undefined, chosen: ChosenRoute | null): number[] {
  if (entry) return stepsUnder(flow, entry.call, chosen !== null && chosen.arrow === entry.call ? [chosen.route] : entry.scenario.routes);
  if (chosen !== null) return stepsUnder(flow, chosen.arrow, [chosen.route]);
  return flow.map((_, at) => at);
}

// The lit steps are numbered along the flow, from 1: their places in the whole list would start a path at 4.
export function flowLineMarkOf(lit: readonly number[] | null, at: number): FlowLineMark {
  if (lit === null) return { numbered: at + 1 };
  const rank = lit
    .slice()
    .sort((one, other) => one - other)
    .indexOf(at);
  return rank < 0 ? 'dim' : { lit: rank + 1 };
}

// A flow that is only the arrow's own routes says nothing the list of its routes does not.
export function isFlowTold(call: { readonly flow?: readonly unknown[]; readonly routes: readonly unknown[] }): boolean {
  return (call.flow || []).length > call.routes.length;
}

// A branch beside the way to the clicked arrow leads elsewhere; the whole chain when no arrow of it was clicked.
export function hopsTakenOf(chain: PanelChain, clicked: ArrowEnds | null): ArrowEnds[] {
  const isClicked = (hop: ArrowEnds): boolean =>
    clicked !== null && hop.fromService === clicked.fromService && hop.toService === clicked.toService && hop.eventId === clicked.eventId;
  const on = chain.hops.filter(isClicked)[0];
  if (!on) return chain.hops.slice();
  let taken: ArrowEnds[] = [];
  const below = (branch: HopBranch): void => {
    taken.push(chain.hops[branch.hop]!);
    branch.onward.forEach(below);
  };
  const walk = (branch: HopBranch, way: readonly ArrowEnds[]): void => {
    if (chain.hops[branch.hop] === on) {
      taken = taken.concat(way);
      below(branch);
      return;
    }
    branch.onward.forEach((next) => walk(next, way.concat([chain.hops[branch.hop]!])));
  };
  chain.tree.forEach((branch) => walk(branch, []));
  return taken.length === 0 ? chain.hops.slice() : taken;
}

// A single step orders nothing: its lone number would read as a step of a sequence the map does not show.
export function badgesOf(numbered: readonly NumberedStep[]): { readonly of: string; readonly numbers: readonly number[] }[] {
  if (numbered.length < 2) return [];
  const placed: { of: string; numbers: number[] }[] = [];
  numbered.forEach((shown) => {
    const known = placed.filter((other) => other.of === shown.of)[0];
    if (!known) placed.push({ of: shown.of, numbers: [shown.number] });
    else if (known.numbers.indexOf(shown.number) < 0) known.numbers.push(shown.number);
  });
  return placed;
}

// Before a route's name, a badge the size of its line: kept on screen, it would hide the routes named around it.
export function badgeSizeOf(
  numbers: readonly number[],
  onName: boolean,
  screenUnit: number,
): { readonly text: string; readonly scale: number; readonly width: number; readonly height: number } {
  const scale = onName ? 0.75 : screenUnit;
  const text = numbers.join(' · ');
  return { text, scale, width: (10 + text.length * 7) * scale, height: 16 * scale };
}

export function beforeNameOf(name: { readonly x: number; readonly y: number }, width: number): { readonly x: number; readonly y: number } {
  return { x: name.x - width / 2 - 3, y: name.y - 4 };
}

// At the heads, where arrows pile up, numbers would hide each other: halfway along its own part, they stand apart.
export function halfwayAlong(path: string): { readonly x: number; readonly y: number } | null {
  const points: { x: number; y: number }[] = [];
  const pattern = /([\d.-]+),([\d.-]+)/g;
  let found: RegExpExecArray | null;
  while ((found = pattern.exec(path)) !== null) points.push({ x: Number(found[1]), y: Number(found[2]) });
  if (points.length === 0) return null;
  const lengths = points.slice(1).map((point, at) => Math.hypot(point.x - points[at]!.x, point.y - points[at]!.y));
  let left = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (let at = 0; at < lengths.length; at++) {
    if (left <= lengths[at]! && lengths[at]! > 0) {
      const ratio = left / lengths[at]!;
      return { x: points[at]!.x + (points[at + 1]!.x - points[at]!.x) * ratio, y: points[at]!.y + (points[at + 1]!.y - points[at]!.y) * ratio };
    }
    left -= lengths[at]!;
  }
  return points[points.length - 1]!;
}

export function isListed(entry: ListedScenario, filter: string): boolean {
  const said = entry.scenario.title + ' ' + entry.scenario.service + ' ' + (entry.chain ? entry.chain.events.join(' ') : '');
  return !filter || said.toLowerCase().indexOf(filter.toLowerCase()) >= 0;
}

export function othersOf(entries: number): { readonly others: number; readonly filtered: boolean } {
  return { others: Math.max(0, entries - 1), filtered: entries > 10 };
}

// Nobody known is drawn as nobody, rather than the actor of a test further down the chain.
export function causesOriginOf(
  paths: readonly (readonly PanelFlowStep[])[] | undefined,
  scenariosOf: (arrow: number) => readonly CallScenarioGlimpse[],
): { readonly scenario: CallScenarioGlimpse; readonly call: number } | null | undefined {
  const first = paths && paths[0] && paths[0][0];
  if (!first || first.event || first.arrow === undefined) return undefined;
  const arrow = first.arrow;
  const scenario = scenariosOf(arrow).filter((candidate) => (candidate.routes || []).indexOf(first.route ?? '') >= 0)[0];
  return scenario ? { scenario, call: arrow } : null;
}

export function shiftInto(low: number, high: number, from: number, to: number, focus: number | null): number {
  const margin = 24;
  if (high - low > to - from - 2 * margin) return (from + to) / 2 - (focus === null ? (low + high) / 2 : focus);
  if (low < from + margin) return from + margin - low;
  if (high > to - margin) return to - margin - high;
  return 0;
}

/** A service's mark: its two letters on its hue. */
export interface PanelMark {
  readonly letters: string;
  readonly hue: number;
}

/** A piece of a chain's line: a service by its mark, or a text, a service's name or what joins them. */
export type ChainLinePiece = { readonly mark: PanelMark } | { readonly text: string };
