import { childText, drawnElements } from './page-markup';

/** Where a box of the map stands, read from its `translate(x,y)`. */
export interface MapPlace {
  readonly x: number;
  readonly y: number;
}

/** A service drawn on the map of an application. */
export interface MapBox extends MapPlace {
  readonly service: string;
  readonly classes: readonly string[];
  /** What its tooltip says: its name, and how much of its suite its run played. */
  readonly title: string;
  /** What it says under its name: its events, or the application of a partner. */
  readonly sub: string;
}

/** An event arrow, from its emitter to its receiver when the map knows one. */
export interface EventArrow {
  readonly eventId: string;
  readonly from: string;
  readonly to?: string;
  readonly label?: string;
}

/** An HTTP arrow: its kind (`link`, `external`, `ambiguous`…), its index in the map's data, who calls what. */
export interface HttpArrow {
  readonly kind: string;
  readonly index: number;
  readonly from: string;
  readonly to?: string;
  readonly system?: string;
  readonly candidates?: readonly string[];
}

/** An event arrow coming from outside the application, into one of its services. */
export interface IncomingArrow {
  readonly index: number;
  readonly to: string;
  readonly producer?: string;
}

/** A box the map draws outside the services: who sends from outside, or an external API called. */
export interface MapLabel extends MapPlace {
  readonly classes: readonly string[];
  readonly label: string;
}

function placeOf(transform: string | undefined): MapPlace {
  const [, x, y] = /translate\(([-\d.]+),([-\d.]+)\)/.exec(transform ?? '') ?? [];
  if (x === undefined || y === undefined) throw new Error(`A box of the map stands nowhere: ${transform ?? 'no transform'}.`);
  return { x: Number(x), y: Number(y) };
}

function optional<Name extends string>(name: Name, value: string | undefined): Partial<Record<Name, string>> {
  return value === undefined ? {} : ({ [name]: value } as Record<Name, string>);
}

export function mapBoxes(page: string): readonly MapBox[] {
  return drawnElements(page, 'g', 'node').map(({ classes, attributes, body }) => ({
    service: attributes['data-service']!,
    classes,
    title: childText(body, 'title') ?? '',
    sub: childText(body, 'text', 'node-sub') ?? '',
    ...placeOf(attributes['transform']),
  }));
}

export function eventArrows(page: string): readonly EventArrow[] {
  return drawnElements(page, 'g', 'edge').map(({ attributes, body }) => ({
    eventId: attributes['data-event']!,
    from: attributes['data-from']!,
    ...optional('to', attributes['data-to']),
    ...optional('label', childText(body, 'text')),
  }));
}

/** The trunks of the map, one per event two services receive from a same emitter, as `emitter|event`. */
export function eventTrunks(page: string): readonly string[] {
  return drawnElements(page, 'g', 'trunk').map(({ attributes }) => `${attributes['data-from']}|${attributes['data-event']}`);
}

export function httpArrows(page: string): readonly HttpArrow[] {
  return drawnElements(page, 'g', 'call').map(({ classes, attributes }) => ({
    kind: classes[1] ?? '',
    index: Number(attributes['data-call']),
    from: attributes['data-from']!,
    ...optional('to', attributes['data-to']),
    ...optional('system', attributes['data-system']),
    ...(attributes['data-candidates'] === undefined ? {} : { candidates: attributes['data-candidates'].split(',') }),
  }));
}

export function incomingArrows(page: string): readonly IncomingArrow[] {
  return drawnElements(page, 'g', 'incoming').map(({ attributes }) => ({
    index: Number(attributes['data-incoming']),
    to: attributes['data-to']!,
    ...optional('producer', attributes['data-producer']),
  }));
}

function labelledBoxes(page: string, className: string): readonly MapLabel[] {
  return drawnElements(page, 'g', className).map(({ classes, attributes, body }) => ({ classes, label: childText(body, 'text') ?? '', ...placeOf(attributes['transform']) }));
}

/** The boxes of those who send from outside the application. */
export function sourceBoxes(page: string): readonly MapLabel[] {
  return labelledBoxes(page, 'source');
}

/** The boxes of the APIs outside the application its services call. */
export function externalApiBoxes(page: string): readonly MapLabel[] {
  return labelledBoxes(page, 'api');
}

export interface StackedRoute {
  readonly call: number;
  readonly route: string;
  readonly classes: readonly string[];
}

export function stackedRoutes(page: string): readonly StackedRoute[] {
  return drawnElements(page, 'g', 'route').map(({ classes, attributes }) => ({ call: Number(attributes['data-call']), route: attributes['data-route']!, classes }));
}
