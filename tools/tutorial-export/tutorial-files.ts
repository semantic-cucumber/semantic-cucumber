const SHARED_IMPORT = /from '\.\.\/\.\.\/shared\/src\/([\w-]+\.ts)'/g;
const LIBRARY_PACKAGE = /^@semantic-cucumber\//;

interface Manifest {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

/** The tutorials of the site, each a repository: its start on `main`, its end on `solution`. */
export const TUTORIALS = ['start-from-scratch', 'migrate-first-scenario', 'test-a-front'] as const;
export type Tutorial = (typeof TUTORIALS)[number];

export type TutorialApp = 'orders' | 'storefront';

/** The application a tutorial tests, shipped under `app/`. */
export function appOf(tutorial: Tutorial): TutorialApp {
  return tutorial === 'test-a-front' ? 'storefront' : 'orders';
}

/** The modules of `shared/src` a service's sources import, by file name. */
export function sharedModulesImportedBy(sources: readonly string[]): string[] {
  const modules = sources.flatMap((source) => [...source.matchAll(SHARED_IMPORT)].map((match) => match[1] ?? ''));
  return [...new Set(modules)].sort();
}

/** The manifest the Docker image of the service installs: its runtime dependencies, nothing of the bench. */
export function appManifest(serviceManifest: Manifest): Record<string, unknown> {
  return { name: 'orders', private: true, type: 'module', dependencies: serviceManifest.dependencies ?? {} };
}

/** A solution's manifest with the library at the version the export is made for. */
export function withLibraryVersion<M extends Manifest>(manifest: M, version: string): M {
  const pin = (dependencies: Readonly<Record<string, string>> | undefined) =>
    dependencies === undefined
      ? undefined
      : Object.fromEntries(Object.entries(dependencies).map(([name, range]) => [name, LIBRARY_PACKAGE.test(name) ? version : range]));
  const dependencies = pin(manifest.dependencies);
  const devDependencies = pin(manifest.devDependencies);
  return { ...manifest, ...(dependencies === undefined ? {} : { dependencies }), ...(devDependencies === undefined ? {} : { devDependencies }) };
}

/**
 * The bench's page loads its stylesheet from its other host name, a cross-origin sheet the report's offline check
 * needs; a reader's shop has no such check and loads it plainly, under the shop's own title.
 */
export function storefrontPageForReaders(page: string): string {
  const benchStylesheet = /\n\s*<!--[\s\S]*?-->\s*<script>[\s\S]*?remote-theme\.css[\s\S]*?<\/script>/;
  if (!benchStylesheet.test(page) || !page.includes('<title>demo-shop</title>')) throw new Error('The storefront page of the bench changed: tell the exported page what to keep.');
  return page.replace('<title>demo-shop</title>', '<title>Storefront</title>').replace(benchStylesheet, '\n    <link rel="stylesheet" href="/assets/remote-theme.css" />');
}
