import { recordedRequestWith, type BackendMount, type ExternalApiDriver, type RecordedRequest, type StubDefinition } from '../http/external-api.driver';

/** Where a backend's mocks live: under a path of the shared mock server, or on a mock server of its own. */
export interface ResolvedMount {
  /** Absent: the mock server `withExternalApis` declares. */
  readonly server: string | undefined;
  /** Without a trailing slash; empty at the root of its server. */
  readonly prefix: string;
}

/** `/catalog` is a path under the shared mock server; `http://localhost:9092/payments` another server, under a path. */
export function resolvedMount(at: string): ResolvedMount {
  if (at.startsWith('/')) return { server: undefined, prefix: withoutTrailingSlash(at) };
  const url = new URL(at);
  return { server: url.origin, prefix: withoutTrailingSlash(url.pathname) };
}

/** Where a mount point puts a backend, the same text for two that share it; empty at the root of the shared server. */
export function mountAddress(at: string | undefined): string {
  if (at === undefined) return '';
  const { server, prefix } = resolvedMount(at);
  return `${server ?? ''}${prefix}`;
}

/** What `mocks.mountPoints` declares wrong, said by whoever speaks the project's language. */
export type MountPointProblem =
  | { readonly kind: 'missingAt'; readonly backend: string }
  | { readonly kind: 'queryOrFragment' | 'neitherPathNorUrl' | 'sharedRoot'; readonly backend: string; readonly at: string }
  | { readonly kind: 'nested'; readonly outer: string; readonly outerPrefix: string; readonly inner: string; readonly innerPrefix: string };

/** Checked before anything runs; a value that is not text is reported, since the JSON file is read unchecked. */
export function mountPointProblems(mountPoints: Readonly<Record<string, unknown>>): MountPointProblem[] {
  const problems: MountPointProblem[] = [];
  const readable: [string, ResolvedMount][] = [];
  for (const [backend, at] of Object.entries(mountPoints)) {
    const problem = unreadableMountPoint(backend, at);
    if (problem !== undefined) problems.push(problem);
    else readable.push([backend, resolvedMount(at as string)]);
  }
  return [...problems, ...nestedMountPoints(readable)];
}

function unreadableMountPoint(backend: string, at: unknown): MountPointProblem | undefined {
  if (typeof at !== 'string') return { kind: 'missingAt', backend };
  if (/[?#]/.test(at)) return { kind: 'queryOrFragment', backend, at };
  if (at.startsWith('/')) return resolvedMount(at).prefix === '' ? { kind: 'sharedRoot', backend, at } : undefined;
  return isUrl(at) && URL.canParse(at) ? undefined : { kind: 'neitherPathNorUrl', backend, at };
}

function nestedMountPoints(readable: readonly (readonly [string, ResolvedMount])[]): MountPointProblem[] {
  return readable.flatMap(([backend, mount], index) =>
    readable.slice(index + 1).flatMap(([other, otherMount]): MountPointProblem[] => {
      if (mount.server !== otherMount.server) return [];
      const [outer, inner] = mount.prefix.length <= otherMount.prefix.length ? [[backend, mount], [other, otherMount]] as const : [[other, otherMount], [backend, mount]] as const;
      if (outer[1].prefix !== '' && !holds(outer[1].prefix, inner[1].prefix)) return [];
      return [{ kind: 'nested', outer: outer[0], outerPrefix: outer[1].prefix || '/', inner: inner[0], innerPrefix: inner[1].prefix || '/' }];
    }),
  );
}

/**
 * A backend's view of a mock server, under its prefix: its mocks are placed under it, and it reads only the calls that
 * reached it, the prefix taken off, so its operations keep matching the routes they declare.
 */
export class MountedApiDriver implements ExternalApiDriver {
  /** @internal */
  readonly mount: BackendMount;

  constructor(
    private readonly server: ExternalApiDriver,
    private readonly prefix: string,
  ) {
    this.mount = {
      server,
      pathOnServer: (path) => `${prefix}${path}`,
      asDeclared: (request) => this.underPrefix([request])[0] ?? request,
    };
  }

  loadBaseline(): Promise<void> {
    return this.server.loadBaseline();
  }

  stub(stub: StubDefinition): Promise<void> {
    return this.server.stub({ ...stub, match: { ...stub.match, path: this.mount.pathOnServer(stub.match.path) } });
  }

  placed(name: string): unknown {
    return this.server.placed(name);
  }

  async recorded(name: string): Promise<RecordedRequest[]> {
    return this.underPrefix(await this.server.recorded(name));
  }

  async everything(): Promise<RecordedRequest[]> {
    return this.underPrefix(await this.server.everything());
  }

  mappings(): Promise<readonly Readonly<Record<string, unknown>>[]> {
    return this.server.mappings?.() ?? Promise.resolve([]);
  }

  private underPrefix(requests: readonly RecordedRequest[]): RecordedRequest[] {
    if (this.prefix === '') return [...requests];
    return requests.flatMap((request) => {
      const url = withoutPrefix(request.url, this.prefix);
      return url === undefined ? [] : [recordedRequestWith(request, { url, calledUrl: request.calledUrl ?? request.url })];
    });
  }
}

/** The URL with the prefix taken off its path, a path alone as WireMock writes it or a full URL as the browser does. */
function withoutPrefix(url: string, prefix: string): string | undefined {
  const absolute = isUrl(url);
  const parsed = new URL(url, 'http://mounted.invalid');
  if (!holds(prefix, parsed.pathname)) return undefined;
  const path = parsed.pathname.slice(prefix.length) || '/';
  const rest = `${path}${parsed.search}${parsed.hash}`;
  return absolute ? `${parsed.origin}${rest}` : rest;
}

function holds(prefix: string, path: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

function isUrl(text: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(text);
}

function withoutTrailingSlash(path: string): string {
  return path.replace(/\/+$/, '');
}
