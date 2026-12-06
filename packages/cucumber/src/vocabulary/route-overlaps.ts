import type { RecordedRequest } from '@semantic-cucumber/system';
import type { MessageKey, Translate } from '../i18n';
/** A route an external API declares, under the backend whose URL the application holds. */
export interface DeclaredRoute {
  readonly system: string;
  readonly backend: string;
  readonly operation: string;
  /** The name the steps import its system by: what an editor names, the system key being the run's. */
  readonly variable?: string;
  readonly method: string;
  readonly path: string;
  readonly reads?: boolean;
  /** Its `match` names a body: on a shared route, WireMock and the run tell its calls apart by it. */
  readonly distinguishedByBody: boolean;
  /** Present when it is distinguished by its body: whether a call carries that body. */
  readonly carries?: (request: RecordedRequest) => boolean;
  /** Where its backend is mocked (`mocks.mountPoints`), empty at the root of the shared server: only one address can be shared. */
  readonly address: string;
}

/** One call two backends could both answer: its mock, its coverage and « mock never called » could go to the wrong one. */
export interface RouteOverlap {
  readonly method: string;
  readonly path: string;
  readonly routes: readonly [DeclaredRoute, DeclaredRoute];
}

const PARAMETER = /:[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * The routes of different backends that one call could reach, on a mock server they share. Two views of one
 * backend are left alone, and so are two operations both told apart by their body: refusing what can be told apart
 * would block a project that works.
 */
export function routeOverlaps(routes: readonly DeclaredRoute[]): RouteOverlap[] {
  const found = new Map<string, RouteOverlap>();
  routes.forEach((left, index) => {
    for (const right of routes.slice(index + 1)) {
      if (!overlap(left, right)) continue;
      const method = left.method.toUpperCase();
      const path = pathOnly(left.path);
      const key = `${[left.backend, right.backend].sort().join(' ')} ${method} ${path}`;
      if (!found.has(key)) found.set(key, { method, path, routes: [left, right] });
    }
  });
  return [...found.values()];
}

function overlap(left: DeclaredRoute, right: DeclaredRoute): boolean {
  return (
    left.backend !== right.backend &&
    left.address === right.address &&
    left.method.toUpperCase() === right.method.toUpperCase() &&
    !(left.distinguishedByBody && right.distinguishedByBody) &&
    routesIntersect(left.path, right.path)
  );
}

/** Whether some path matches both patterns, a `:parameter` standing for one segment's worth of text, as for WireMock. */
export function routesIntersect(left: string, right: string): boolean {
  const leftSegments = pathOnly(left).split('/');
  const rightSegments = pathOnly(right).split('/');
  return leftSegments.length === rightSegments.length && leftSegments.every((segment, index) => segmentsIntersect(segment, rightSegments[index] ?? ''));
}

function segmentsIntersect(left: string, right: string): boolean {
  return segmentPattern(right).test(sampleOf(left)) || segmentPattern(left).test(sampleOf(right));
}

function segmentPattern(segment: string): RegExp {
  const escaped = segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped.replace(PARAMETER, '[^/]+')}$`);
}

/** A text the segment matches: its parameters filled with a placeholder. */
function sampleOf(segment: string): string {
  return segment.replace(PARAMETER, 'x');
}

function pathOnly(path: string): string {
  return path.split('?')[0] ?? path;
}

/** The same lines for check and for the run, which refuse the same routes. */
export function describeRouteOverlaps(overlaps: readonly RouteOverlap[], translate: Translate<MessageKey>): string[] {
  if (overlaps.length === 0) return [];
  return [
    translate('check.routeOverlaps', { count: overlaps.length }),
    ...overlaps.map(({ method, path, routes }) => `    ${method} ${path}   ${routes.map(({ system, operation }) => `${system}.${operation}`).join(' · ')}`),
    translate('check.routeOverlaps.remedy'),
  ];
}
