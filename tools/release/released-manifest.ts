/** The packages published to the registry, in the order a publication must follow: each after those it needs. */
export const PUBLISHED = ['system', 'replay', 'playwright', 'otel', 'cucumber'] as const;

const SCOPE = '@semantic-cucumber/';

type Ranges = Record<string, string>;

export interface Manifest {
  readonly name: string;
  readonly version: string;
  readonly dependencies?: Ranges;
  readonly peerDependencies?: Ranges;
  readonly [field: string]: unknown;
}

/**
 * A manifest as it is published: the release's version, and every other package of the lib it needs at
 * that very version — `cucumber` with a `system` of another publication fails with errors that do not say why.
 * Written at publication only: the workspace keeps its `0.0.0` and `*`, which an exact range would break.
 */
export function releasedManifest(manifest: Manifest, version: string): Manifest {
  return {
    ...manifest,
    version,
    ...pinned('dependencies', manifest.dependencies, version),
    ...pinned('peerDependencies', manifest.peerDependencies, version),
  };
}

function pinned(field: 'dependencies' | 'peerDependencies', ranges: Ranges | undefined, version: string): Partial<Manifest> {
  if (ranges === undefined) return {};
  return { [field]: Object.fromEntries(Object.entries(ranges).map(([name, range]) => [name, name.startsWith(SCOPE) ? version : range])) };
}

/** What a release's tag gives: `v0.1.0-alpha.1` publishes `0.1.0-alpha.1`. */
export function versionOfTag(tag: string): string {
  const version = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(tag)?.[1];
  if (version === undefined) throw new Error(`${tag} is not a release tag: expected v<major>.<minor>.<patch>[-<pre-release>].`);
  return version;
}

/** The entries a published package may hold at its root: anything else is a file that leaked into it. */
export const SHIPPED = new Set(['package.json', 'README.md', 'LICENSE', 'THIRD-PARTY-NOTICES', 'dist', 'bin']);

/** The files of a package's archive that have no business there, as `npm pack --json` lists them. */
export function strayFiles(paths: readonly string[]): string[] {
  return paths.filter((file) => !SHIPPED.has(file.split('/')[0] ?? '') || file.endsWith('.map'));
}

/** The packages of the lib a published declaration file imports though they are never published: TS2307 for its user. */
export function unpublishedImports(declarations: string): string[] {
  const published = new Set<string>(PUBLISHED.map((name) => `${SCOPE}${name}`));
  const imported = librarySpecifiers(declarations).map(packageOf);
  return [...new Set(imported)].filter((name) => !published.has(name));
}

/**
 * The entries below a package root a published declaration file imports: the node10 resolution ignores `exports`,
 * so without `typesVersions` their types are silently `any` for its user, or TS2307 without skipLibCheck.
 */
export function subpathImports(declarations: string): string[] {
  return librarySpecifiers(declarations).filter((specifier) => specifier !== packageOf(specifier));
}

/** What a published declaration file imports from the lib and its user cannot reach. */
export function unreachableImports(declarations: string, typed: ReadonlySet<string> = new Set()): string[] {
  return [...unpublishedImports(declarations), ...subpathImports(declarations).filter((specifier) => !typed.has(specifier))];
}

/** The entries below its root a package gives the node10 resolution the types of. */
export function typedSubpaths(manifest: Manifest): Set<string> {
  const versions = manifest.typesVersions as { readonly '*'?: Record<string, unknown> } | undefined;
  return new Set(Object.keys(versions?.['*'] ?? {}).map((entry) => `${manifest.name}/${entry}`));
}

function librarySpecifiers(declarations: string): string[] {
  const specifiers = [...declarations.matchAll(/(?:from\s+|import\s*\(\s*|import\s+|require\(\s*|declare\s+module\s+|reference\s+types=)['"](@semantic-cucumber\/[^'"]+)['"]/g)].map((match) => match[1]!);
  return [...new Set(specifiers)];
}

function packageOf(specifier: string): string {
  return specifier.split('/').slice(0, 2).join('/');
}
