import type { Cell } from './cells';
import { BROWSER_STEP, frontDependencies } from './front-project';
import { otelDependencies, projectTelemetryFor, semanticConfigFor, serviceFor } from './otel-project';

/** The archives `npm pack` wrote, as a user receives the library. */
export interface Packs {
  readonly system: string;
  readonly cucumber: string;
  readonly otel: string;
  readonly playwright: string;
}

/** A file the cell writes beside the template, by its path in the project. */
export interface ProjectFile {
  readonly path: string;
  readonly content: string;
}

export type StepName = 'install' | 'browser' | 'typecheck' | 'dry-run' | 'run' | 'semantic-run' | 'drivers' | 'sequence' | 'replay';

/** A command of the cell: the binary of a package of the project, and its arguments. */
export interface Step {
  readonly name: StepName;
  /** The command of an installed package, or a file of the project run by Node. */
  readonly bin: { readonly package: string; readonly name: string } | { readonly file: string };
  readonly args: readonly string[];
  /** What Node is started with for this step, when it differs from the cell's. */
  readonly nodeOptions?: string;
}

const CUCUMBER_RANGES = { '10': '^10', latest: 'latest' } as const;
const TYPESCRIPT = '5.9.3';
/**
 * The clients system takes as optional peers, at the bottom of the range it promises or the newest published:
 * the ranges have no upper bound, so the newest is promised too.
 */
export const CLIENT_VERSIONS = {
  lowest: { mysql2: '3.0.0', pg: '8.0.3', redis: '4.0.0', mongodb: '6.0.0', amqplib: '0.10.6', '@confluentinc/kafka-javascript': '1.4.0', 'socket.io-client': '4.0.0' },
  // Between the two ends, a major nobody plays otherwise: the newest of it, for the clients whose range crosses one.
  middle: { mysql2: '3.0.0', pg: '8.0.3', redis: '^5', mongodb: '^6', amqplib: '^1', '@confluentinc/kafka-javascript': '1.4.0', 'socket.io-client': '4.0.0' },
  highest: { mysql2: 'latest', pg: 'latest', redis: 'latest', mongodb: 'latest', amqplib: 'latest', '@confluentinc/kafka-javascript': 'latest', 'socket.io-client': 'latest' },
} as const;

/** The server a driver cell plays the socket.io client against: of the major the client range promises. */
export const SOCKET_IO_SERVER = { 'socket.io': '^4' } as const;

/** The file a driver cell runs: the engines against their contracts, through the installed library. */
export const DRIVERS_CHECK = 'drivers.check.ts';

const LOADER_PACKAGES = { tsx: { tsx: '^4' }, 'ts-node': { 'ts-node': '^10.9.2' }, native: {}, compiled: {} } as const;

const SUITE = 'test/integration';
const FEATURES = `${SUITE}/features/**/*.feature`;
const SUPPORT = ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'];
const COMPILED_SUPPORT = ['dist/test/integration/semantics/**/*.js', 'dist/test/integration/steps/**/*.js'];

export function manifestFor(cell: Cell, packs: Packs): ProjectFile {
  const manifest = {
    name: `compat-${cell.id}`,
    private: true,
    ...(cell.module === 'esm' ? { type: 'module' } : {}),
    devDependencies: {
      '@cucumber/cucumber': CUCUMBER_RANGES[cell.cucumber],
      '@semantic-cucumber/cucumber': `file:${packs.cucumber}`,
      '@semantic-cucumber/system': `file:${packs.system}`,
      '@types/node': `^${cell.node}`,
      typescript: TYPESCRIPT,
      ...LOADER_PACKAGES[cell.loader],
      ...(cell.clients === undefined ? {} : { ...CLIENT_VERSIONS[cell.clients], ...SOCKET_IO_SERVER }),
      ...otelDependencies(cell, packs),
      ...frontDependencies(cell, packs),
      // Below the floor on purpose: pg 8.0.0 never answers on today's Node.
      ...(cell.control === 'old-client' ? { pg: '8.0.0' } : {}),
    },
  };
  return { path: 'package.json', content: `${JSON.stringify(manifest, null, 2)}\n` };
}

/** The module setting each resolution goes with: `bundler` asks for an ESM one, `node10` follows the project. */
function moduleSetting(cell: Cell): string {
  if (cell.resolution === 'nodenext') return 'nodenext';
  if (cell.resolution === 'bundler') return 'preserve';
  return cell.module === 'esm' ? 'esnext' : 'commonjs';
}

export function tsconfigFor(cell: Cell): ProjectFile {
  // The template imports its files by their .ts name, which Node's own TypeScript requires: a compiled
  // project rewrites them to .js, the others only check types.
  const emission =
    cell.loader === 'compiled'
      ? { outDir: 'dist', rootDir: '.', rewriteRelativeImportExtensions: true }
      : { noEmit: true, allowImportingTsExtensions: true };
  const compilerOptions = {
    target: 'ES2022',
    lib: ['ES2022'],
    module: moduleSetting(cell),
    moduleResolution: cell.resolution,
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    types: ['node'],
    ...emission,
  };
  const include = ['service/**/*.ts', 'test/**/*.ts', ...(cell.clients === undefined ? [] : [DRIVERS_CHECK])];
  const tsconfig = { compilerOptions, include };
  return { path: 'tsconfig.json', content: `${JSON.stringify(tsconfig, null, 2)}\n` };
}

/** Where Cucumber finds the support code, and what registers TypeScript before it loads. */
function supportOptions(cell: Cell): Record<string, unknown> {
  const files = cell.loader === 'compiled' ? COMPILED_SUPPORT : SUPPORT;
  const key = cell.module === 'esm' ? 'import' : 'require';
  if (cell.loader === 'ts-node') return { [key]: files, requireModule: ['ts-node/register'] };
  if (cell.loader === 'tsx' && cell.module === 'cjs') return { [key]: files, requireModule: ['tsx/cjs'] };
  return { [key]: files };
}

/**
 * In the suite's folder, where semantic-cucumber run reads it: one at the project root may describe another
 * suite, and is left alone. Its paths stay relative to the project, the folder Cucumber runs from.
 */
export function cucumberConfigFor(cell: Cell): ProjectFile {
  const options = { paths: [FEATURES], ...supportOptions(cell), format: ['summary'] };
  const body = JSON.stringify(options, null, 2);
  return cell.module === 'esm'
    ? { path: `${SUITE}/cucumber.mjs`, content: `export default ${body};\n` }
    : { path: `${SUITE}/cucumber.cjs`, content: `module.exports = { default: ${body} };\n` };
}

/**
 * What the cell's Node is started with. An ESM project registers tsx by `--import`, a CommonJS one through
 * Cucumber's `requireModule`; Node 22 strips types only behind a flag, which later versions dropped.
 */
export function nodeOptionsFor(cell: Cell): string {
  if (cell.loader === 'tsx' && cell.module === 'esm') return '--import tsx';
  if (cell.loader === 'native' && cell.node === 22) return '--experimental-strip-types --no-warnings';
  return '';
}

const TSC = { package: 'typescript', name: 'tsc' };
const CUCUMBER_JS = { package: '@cucumber/cucumber', name: 'cucumber-js' };
const SEMANTIC_CUCUMBER = { package: '@semantic-cucumber/cucumber', name: 'semantic-cucumber' };

/** How Node loads a TypeScript file it is handed directly, outside Cucumber, in this cell. */
export function scriptNodeOptionsFor(cell: Cell): string {
  if (cell.loader === 'ts-node') return '--require ts-node/register';
  if (cell.loader === 'tsx') return cell.module === 'esm' ? '--import tsx' : '--require tsx/cjs';
  return nodeOptionsFor(cell);
}

/** The checks of a cell, in order: a compiled project's typecheck is its build; a driver cell checks its engines. */
export function stepsFor(cell: Cell): Step[] {
  const typecheck = cell.loader === 'compiled' ? ['-p', 'tsconfig.json'] : ['-p', 'tsconfig.json', '--noEmit'];
  if (cell.clients !== undefined) {
    if (cell.loader === 'compiled') throw new Error('A driver cell runs its check from source: give it a TypeScript loader.');
    return [
      { name: 'typecheck', bin: TSC, args: typecheck },
      { name: 'drivers', bin: { file: DRIVERS_CHECK }, args: [], nodeOptions: scriptNodeOptionsFor(cell) },
    ];
  }
  const config = ['--config', cucumberConfigFor(cell).path];
  // Only the run starts the service, or serves the page: Cucumber alone would call a port nobody listens on.
  if (cell.otel !== undefined || cell.front !== undefined) {
    return [
      ...(cell.front === undefined ? [] : [BROWSER_STEP]),
      { name: 'typecheck', bin: TSC, args: typecheck },
      { name: 'dry-run', bin: CUCUMBER_JS, args: [...config, '--dry-run'] },
      { name: 'semantic-run', bin: SEMANTIC_CUCUMBER, args: ['run', '--no-serve'] },
    ];
  }
  return [
    { name: 'typecheck', bin: TSC, args: typecheck },
    { name: 'dry-run', bin: CUCUMBER_JS, args: [...config, '--dry-run'] },
    { name: 'run', bin: CUCUMBER_JS, args: config },
    { name: 'semantic-run', bin: SEMANTIC_CUCUMBER, args: ['run', '--no-serve'] },
  ];
}

/**
 * pnpm runs no install script it was not told to: tsx's esbuild needs one, as in any pnpm project using tsx.
 * The library's own packages need none.
 */
export function pnpmWorkspaceFor(cell: Cell): ProjectFile | undefined {
  if (cell.packageManager !== 'pnpm') return undefined;
  const builds: [string, boolean][] = [
    ...(cell.loader === 'tsx' ? [['esbuild', true] as [string, boolean]] : []),
    // Kafka's client fetches its native binary at install, as it would in the user's project.
    ...(cell.clients === undefined ? [] : [["'@confluentinc/kafka-javascript'", true] as [string, boolean]]),
    // Refused, as the otel README says: protobufjs's script only prints a version warning.
    ...(cell.otel === undefined ? [] : [['protobufjs', false] as [string, boolean]]),
  ];
  if (builds.length === 0) return undefined;
  return { path: 'pnpm-workspace.yaml', content: `allowBuilds:\n${builds.map(([name, allowed]) => `  ${name}: ${allowed}\n`).join('')}` };
}

export function projectFilesFor(cell: Cell, packs: Packs): ProjectFile[] {
  const workspace = pnpmWorkspaceFor(cell);
  return [
    manifestFor(cell, packs),
    tsconfigFor(cell),
    cucumberConfigFor(cell),
    ...(workspace === undefined ? [] : [workspace]),
    ...(cell.otel === undefined ? [] : [serviceFor(cell), semanticConfigFor(cell), ...projectTelemetryFor(cell)]),
  ];
}

const CUCUMBER_IMPORT = "import { initSemantics } from '@semantic-cucumber/cucumber';";

/**
 * init.ts of the two-copies control: system imported as ESM, cucumber required as CommonJS beside it — the
 * mixture 050 feared, which the probe must catch.
 */
export function withTwoCopies(initSource: string): string {
  if (!initSource.includes(CUCUMBER_IMPORT)) throw new Error('init.ts no longer imports initSemantics as the control expects.');
  return initSource.replace(
    CUCUMBER_IMPORT,
    [
      "import { createRequire } from 'node:module';",
      "const { initSemantics } = createRequire(join(process.cwd(), 'package.json'))('@semantic-cucumber/cucumber') as typeof import('@semantic-cucumber/cucumber');",
    ].join('\n'),
  );
}
