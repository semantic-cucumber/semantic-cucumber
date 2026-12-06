import { mountPointProblems } from '@semantic-cucumber/system/internal';

export type MountPathProblem =
  | { readonly kind: 'notAPath' }
  | { readonly kind: 'nested'; readonly other: string; readonly otherPath: string }
  | { readonly kind: 'alreadyGiven'; readonly at: string };

export class MountPathError extends Error {
  constructor(
    readonly api: string,
    readonly path: string,
    readonly problem: MountPathProblem,
  ) {
    super(`The path ${path} of ${api} is refused: ${problem.kind}.`);
    this.name = 'MountPathError';
  }
}

const PATH = /^\/[\w\-./]*$/;
// A client resolves `.` and `..` and may fold `//`: mocks placed under such a path would never be called.
const UNRESOLVED_SEGMENT = /(^|\/)(\.{1,2})?(\/|$)/;
const WHOLE_ADDRESS = /^https?:\/\//i;

// Typed with or without its leading slash; a whole address copied from the test configuration gives its path.
export function normalizedMountPath(typed: string): string {
  const trimmed = typed.trim();
  const path = WHOLE_ADDRESS.test(trimmed) && URL.canParse(trimmed) ? pathOfAddress(trimmed) : trimmed;
  const inner = path.replace(/^\/+|\/+$/g, '');
  return inner === '' ? '' : `/${inner}`;
}

// The query and the fragment are kept, so the path is refused as the person gave it rather than cut without a word.
function pathOfAddress(address: string): string {
  const url = new URL(address);
  return `${url.pathname}${url.search}${url.hash}`;
}

// A mount point on a mock server of its own is never the same as a path, whatever its URL holds.
export function declaresMountPath(declared: string, path: string): boolean {
  return declared.startsWith('/') && normalizedMountPath(declared) === path;
}

export function mountPathProblem(api: string, typed: string, others: Readonly<Record<string, string>>): MountPathProblem | undefined {
  const path = normalizedMountPath(typed);
  if (!PATH.test(path) || UNRESOLVED_SEGMENT.test(path.slice(1))) return { kind: 'notAPath' };
  const nested = mountPointProblems({ ...withoutApi(others, api), [api]: path }).find(
    (problem) => problem.kind === 'nested' && (problem.outer === api || problem.inner === api),
  );
  if (nested?.kind !== 'nested') return undefined;
  const other = nested.outer === api ? nested.inner : nested.outer;
  return { kind: 'nested', other, otherPath: others[other] ?? '' };
}

// Before the questions that complete a declaration: answering them for a value refused in the end wastes the person's time.
export function refuseNoPath(api: string, typed: string): void {
  if (normalizedMountPath(typed) !== '' && mountPathProblem(api, typed, {})?.kind === 'notAPath') throw new MountPathError(api, typed.trim(), { kind: 'notAPath' });
}

function withoutApi(paths: Readonly<Record<string, string>>, api: string): Record<string, string> {
  return Object.fromEntries(Object.entries(paths).filter(([other]) => other !== api));
}
