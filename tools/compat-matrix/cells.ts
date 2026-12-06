import type { ControlKind } from './verdict';

/** The axes a project the library has never seen may differ on. */
export const AXES = {
  node: [22, 24, 26],
  module: ['esm', 'cjs'],
  loader: ['tsx', 'ts-node', 'native', 'compiled'],
  resolution: ['nodenext', 'bundler', 'node10'],
  packageManager: ['npm', 'pnpm'],
  cucumber: ['10', 'latest'],
} as const;

export type Axis = keyof typeof AXES;
export type NodeMajor = (typeof AXES.node)[number];
export type ModuleType = (typeof AXES.module)[number];
export type Loader = (typeof AXES.loader)[number];
export type Resolution = (typeof AXES.resolution)[number];
export type PackageManager = (typeof AXES.packageManager)[number];
export type CucumberLine = (typeof AXES.cucumber)[number];

export interface Cell {
  readonly id: string;
  readonly node: NodeMajor;
  readonly module: ModuleType;
  readonly loader: Loader;
  readonly resolution: Resolution;
  readonly packageManager: PackageManager;
  readonly cucumber: CucumberLine;
  /**
   * A control cell is built wrong on purpose: `two-copies` loads cucumber as CommonJS beside system as ESM,
   * `old-client` installs pg below the floor system promises, `own-sdk` starts the service's own OpenTelemetry first.
   */
  readonly control?: ControlKind;
  /**
   * A driver cell installs the database and bus clients, at the lowest or the highest version promised, or — for the
   * clients whose promised range crosses a major — at the newest of the major in between.
   */
  readonly clients?: 'lowest' | 'middle' | 'highest';
  /**
   * An otel cell runs the service in a process of its own, instrumented by @semantic-cucumber/otel, with
   * OpenTelemetry at the lowest or the highest version its peers admit — or `alongside` the service's own SDK,
   * started as in production, in another version than the library's.
   */
  readonly otel?: 'lowest' | 'highest' | 'alongside';
  /**
   * A front cell drives a page in Chromium through @semantic-cucumber/playwright, with Playwright at the floor
   * its peer admits or the newest published.
   */
  readonly front?: 'lowest' | 'highest';
}

type Values = Partial<Omit<Cell, 'id' | 'control' | 'clients' | 'otel' | 'front'>>;

/**
 * Whether a project could be set up this way at all, whatever the library. ts-node has no reliable ESM loader,
 * and emits CommonJS from a tsconfig only when the module setting allows it; compiled CommonJS cannot come from
 * the bundler resolution, which requires an ESM module setting.
 */
export function isFeasible(values: Values): boolean {
  if (values.loader === 'ts-node' && values.module === 'esm') return false;
  if (values.loader === 'ts-node' && values.resolution === 'bundler') return false;
  if (values.loader === 'compiled' && values.module === 'cjs' && values.resolution === 'bundler') return false;
  return true;
}

/**
 * Every pair of values of two axes played at least once, not every combination: a dozen cells instead of
 * several hundred. Computed once, then written out so that a cell reads as the project it stands for.
 */
export const CELLS: readonly Cell[] = [
  { id: 'n22-cjs-compiled-node10-pnpm-c10', node: 22, module: 'cjs', loader: 'compiled', resolution: 'node10', packageManager: 'pnpm', cucumber: '10' },
  { id: 'n22-cjs-tsnode-nodenext-pnpm-c10', node: 22, module: 'cjs', loader: 'ts-node', resolution: 'nodenext', packageManager: 'pnpm', cucumber: '10' },
  { id: 'n22-cjs-tsx-nodenext-pnpm-latest', node: 22, module: 'cjs', loader: 'tsx', resolution: 'nodenext', packageManager: 'pnpm', cucumber: 'latest' },
  { id: 'n22-esm-native-bundler-npm-latest', node: 22, module: 'esm', loader: 'native', resolution: 'bundler', packageManager: 'npm', cucumber: 'latest' },
  { id: 'n24-cjs-native-node10-npm-c10', node: 24, module: 'cjs', loader: 'native', resolution: 'node10', packageManager: 'npm', cucumber: '10' },
  { id: 'n24-cjs-tsnode-node10-npm-latest', node: 24, module: 'cjs', loader: 'ts-node', resolution: 'node10', packageManager: 'npm', cucumber: 'latest' },
  { id: 'n24-cjs-tsx-bundler-pnpm-c10', node: 24, module: 'cjs', loader: 'tsx', resolution: 'bundler', packageManager: 'pnpm', cucumber: '10' },
  { id: 'n24-esm-compiled-nodenext-npm-latest', node: 24, module: 'esm', loader: 'compiled', resolution: 'nodenext', packageManager: 'npm', cucumber: 'latest' },
  { id: 'n26-cjs-native-nodenext-pnpm-latest', node: 26, module: 'cjs', loader: 'native', resolution: 'nodenext', packageManager: 'pnpm', cucumber: 'latest' },
  { id: 'n26-cjs-tsnode-nodenext-pnpm-c10', node: 26, module: 'cjs', loader: 'ts-node', resolution: 'nodenext', packageManager: 'pnpm', cucumber: '10' },
  { id: 'n26-esm-compiled-bundler-pnpm-c10', node: 26, module: 'esm', loader: 'compiled', resolution: 'bundler', packageManager: 'pnpm', cucumber: '10' },
  { id: 'n26-esm-tsx-node10-npm-latest', node: 26, module: 'esm', loader: 'tsx', resolution: 'node10', packageManager: 'npm', cucumber: 'latest' },
];

/** The cells that prove the probe: each must be caught, or the matrix's green says nothing. */
export const CONTROL_CELLS: readonly Cell[] = [
  { id: 'control-two-copies', node: 24, module: 'esm', loader: 'tsx', resolution: 'nodenext', packageManager: 'npm', cucumber: 'latest', control: 'two-copies' },
  // A driver cell: played with --drivers. pg 8.0.0 would hang at its first query; npm refuses to install it below the
  // floor, pnpm installs it on a warning, and then the library must refuse it before it hangs.
  { id: 'control-old-client', node: 22, module: 'cjs', loader: 'ts-node', resolution: 'nodenext', packageManager: 'pnpm', cucumber: '10', clients: 'lowest', control: 'old-client' },
];

/**
 * The cells that load the database and bus clients through the installed library, played with `--drivers`
 * against the engines of drivers/docker-compose.yml. What decides whether a client loads: the build of
 * system that loads it, pnpm's isolation, the client's version, and Node's ABI for Kafka's native binary.
 */
export const DRIVER_CELLS: readonly Cell[] = [
  { id: 'drivers-n22-cjs-tsnode-npm-lowest', node: 22, module: 'cjs', loader: 'ts-node', resolution: 'nodenext', packageManager: 'npm', cucumber: '10', clients: 'lowest' },
  { id: 'drivers-n24-esm-tsx-pnpm-highest', node: 24, module: 'esm', loader: 'tsx', resolution: 'bundler', packageManager: 'pnpm', cucumber: 'latest', clients: 'highest' },
  { id: 'drivers-n24-cjs-native-pnpm-lowest', node: 24, module: 'cjs', loader: 'native', resolution: 'nodenext', packageManager: 'pnpm', cucumber: 'latest', clients: 'lowest' },
  { id: 'drivers-n26-esm-native-npm-highest', node: 26, module: 'esm', loader: 'native', resolution: 'nodenext', packageManager: 'npm', cucumber: '10', clients: 'highest' },
  { id: 'drivers-n24-cjs-tsx-npm-middle', node: 24, module: 'cjs', loader: 'tsx', resolution: 'nodenext', packageManager: 'npm', cucumber: 'latest', clients: 'middle' },
];

/**
 * The cells that start the service with `node --import @semantic-cucumber/otel/register`, played with `--otel`
 * against the MySQL of drivers/docker-compose.yml. The service's module system decides which loader hook patches
 * it, and pnpm's isolation decides whether the hook the package registers resolves at all.
 */
export const OTEL_CELLS: readonly Cell[] = [
  { id: 'otel-n22-cjs-tsnode-npm-lowest', node: 22, module: 'cjs', loader: 'ts-node', resolution: 'nodenext', packageManager: 'npm', cucumber: '10', otel: 'lowest' },
  { id: 'otel-n24-esm-tsx-pnpm-highest', node: 24, module: 'esm', loader: 'tsx', resolution: 'bundler', packageManager: 'pnpm', cucumber: 'latest', otel: 'highest' },
  { id: 'otel-n24-cjs-native-pnpm-lowest', node: 24, module: 'cjs', loader: 'native', resolution: 'node10', packageManager: 'pnpm', cucumber: 'latest', otel: 'lowest' },
  { id: 'otel-n26-esm-native-npm-highest', node: 26, module: 'esm', loader: 'native', resolution: 'nodenext', packageManager: 'npm', cucumber: '10', otel: 'highest' },
  // A control until the library shares the service's SDK: OpenTelemetry takes one per process, and the service's own
  // starts first. It passes when the instrumentation says so, and fails if the sequences go missing without a word.
  { id: 'otel-n24-esm-native-npm-alongside', node: 24, module: 'esm', loader: 'native', resolution: 'nodenext', packageManager: 'npm', cucumber: 'latest', otel: 'alongside', control: 'own-sdk' },
];

/**
 * The cells that serve a static page and play the front template in a browser, played with `--front`: the
 * library's browser client loaded from the project's module system and package manager, Playwright's Chromium
 * on each Node, and the replay the report shows.
 */
export const FRONT_CELLS: readonly Cell[] = [
  { id: 'front-n22-cjs-tsnode-npm-lowest', node: 22, module: 'cjs', loader: 'ts-node', resolution: 'nodenext', packageManager: 'npm', cucumber: '10', front: 'lowest' },
  { id: 'front-n24-esm-tsx-pnpm-highest', node: 24, module: 'esm', loader: 'tsx', resolution: 'bundler', packageManager: 'pnpm', cucumber: 'latest', front: 'highest' },
  { id: 'front-n24-cjs-native-pnpm-lowest', node: 24, module: 'cjs', loader: 'native', resolution: 'node10', packageManager: 'pnpm', cucumber: 'latest', front: 'lowest' },
  { id: 'front-n26-esm-native-npm-highest', node: 26, module: 'esm', loader: 'native', resolution: 'nodenext', packageManager: 'npm', cucumber: '10', front: 'highest' },
];

const AXIS_NAMES = Object.keys(AXES) as Axis[];

/** The feasible pairs of values no cell plays, as `axis=value + axis=value`. */
export function uncoveredPairs(cells: readonly Cell[]): string[] {
  const uncovered: string[] = [];
  AXIS_NAMES.forEach((first, index) => {
    for (const second of AXIS_NAMES.slice(index + 1)) {
      for (const firstValue of AXES[first]) {
        for (const secondValue of AXES[second]) {
          const pair = { [first]: firstValue, [second]: secondValue } as Values;
          if (!isFeasible(pair)) continue;
          const played = cells.some((cell) => cell[first] === firstValue && cell[second] === secondValue);
          if (!played) uncovered.push(`${first}=${firstValue} + ${second}=${secondValue}`);
        }
      }
    }
  });
  return uncovered;
}

/** The cells a run selects: all of them, or those whose id contains one of the filters. */
export function selectedCells(cells: readonly Cell[], filters: readonly string[]): Cell[] {
  if (filters.length === 0) return [...cells];
  return cells.filter((cell) => filters.some((filter) => cell.id.includes(filter)));
}
