import { quoted, type SourceStyle } from '../source/source-style';

import type { HttpAccess } from '../../vocabulary/outcome-kind';
import { capitalizeFirst } from '../../support/text/capitalize-first';

export type { HttpAccess };

/** A use case triggered over HTTP, as `docs/reference.md` declares one: no actor in it, whoever performs it the application decides. */
export interface UseCaseSpec {
  readonly name: string;
  readonly description: string;
  /** `DELETE /v1/warehouses/:id`: its `:segments` become the keys of the input `exec` receives. */
  readonly route: string;
  readonly access: HttpAccess;
}

export const ROUTE = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) \/\S*$/;

/**
 * The declaration: each `:segment` of the route is a key of the input `exec` receives, handed to `http.call` as
 * `params`. A file's habit of a blank line before `exec` is kept.
 */
export function useCaseSource(spec: UseCaseSpec, style: SourceStyle, blankBeforeExec = false): string {
  const { indent } = style;
  const inner = indent + indent;
  const parameters = routeParameters(spec.route);
  const signature = ['http', ...inputParameter(parameters)].join(', ');
  const call = parameters.length === 0 ? 'http.call()' : `http.call({ params: { ${parameters.join(', ')} } })`;
  const [method = '', path = ''] = spec.route.split(' ');
  return [
    `export const ${spec.name} = UseCases.create({`,
    `${indent}description: ${quoted(spec.description, style)},`,
    `${indent}http: {`,
    `${inner}route: { method: ${quoted(method, style)}, path: ${quoted(path, style)} },`,
    `${inner}access: ${quoted(spec.access, style)},`,
    ...(blankBeforeExec ? [''] : []),
    `${inner}exec: (${signature}) => ${call},`,
    `${indent}},`,
    '});',
  ].join('\n');
}

/** The page a use case of the screen opens first: its constant, and its route, whose `:segments` it takes. */
export interface OpenedPage {
  readonly name: string;
  readonly route: string;
}

/** A use case played on the screen, as `docs/reference.md` declares one. */
export interface UiUseCaseSpec {
  readonly name: string;
  readonly description: string;
  readonly page: OpenedPage;
  readonly access: HttpAccess;
}

/**
 * The declaration: `exec` opens its page first, as a use case of the screen must, each `:segment` of the page's route
 * a key of its input; the gestures after it are the author's.
 */
export function uiUseCaseSource(spec: UiUseCaseSpec, style: SourceStyle): string {
  const { indent } = style;
  const inner = indent + indent;
  const parameters = routeParameters(spec.page.route);
  const signature = ['actor', ...inputParameter(parameters)].join(', ');
  const opened = parameters.length === 0 ? spec.page.name : `${spec.page.name}, { ${parameters.join(', ')} }`;
  return [
    `export const ${spec.name} = UseCases.create({`,
    `${indent}description: ${quoted(spec.description, style)},`,
    `${indent}ui: {`,
    `${inner}access: ${quoted(spec.access, style)},`,
    `${inner}exec: async (${signature}) => {`,
    `${inner}${indent}await actor.open(${opened});`,
    `${inner}},`,
    `${indent}},`,
    '});',
  ].join('\n');
}

/** The one object an `exec` receives its values in, each key typed beside it; no parameter at all when there is nothing to receive. */
function inputParameter(keys: readonly string[]): string[] {
  return keys.length === 0 ? [] : [`{ ${keys.join(', ')} }: { ${keys.map((key) => `${key}: string`).join('; ')} }`];
}

export function routeParameters(route: string): string[] {
  return [...route.matchAll(/:([A-Za-z_]\w*)/g)].map((match) => match[1]!);
}

/** `deleteWarehouse` reads `Delete warehouse`. */
export function describeName(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return capitalizeFirst(words);
}

export function blankLineBeforeExec(source: string): boolean {
  return /(?:route|access):[^\n]*\n[ \t]*\n[ \t]*exec:/.test(source);
}

/** A use case an event triggers: it names the event, and no actor calls it. */
export function eventUseCaseSource(name: string, description: string, event: string, style: SourceStyle): string {
  return [`export const ${name} = UseCases.create({`, `${style.indent}description: ${quoted(description, style)},`, `${style.indent}message: ${event},`, '});'].join('\n');
}
