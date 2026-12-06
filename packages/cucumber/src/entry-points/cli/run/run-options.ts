import { stackNamesOf } from '../../../configuration/project/run-stacks';
import type { CommandLine } from '../command-line/command-line';
import { combined, projectSourcesOf, REPORTS, ROOT, ROUTES, routeOptionsOf, type ProjectSources, type RouteOptions } from '../command-line/project-options';
import { writesReportOnly } from './run-serving';

// No --features nor --steps: Cucumber plays what the suite's configuration names, or features/ and steps/ without one.
export const RUN_SPECIFICATION = combined(ROOT, REPORTS, ROUTES, {
  flags: ['--all-scenarios', '--serve', '--no-serve', '--open', '--reuse-env', '--fresh', '--observe'],
  values: ['--stack', '--tags', '--profile', '--port'],
  companions: { '--fresh': '--reuse-env' },
});

/** Where `run` plays: whether the report is served depends on it as much as on the line. */
export interface RunPlace {
  readonly env: NodeJS.ProcessEnv;
  readonly stdoutIsTerminal: boolean;
}

export class RunOptions {
  readonly sources: ProjectSources;
  readonly routes: RouteOptions;
  /** The folders or `.feature` files to play instead of every feature. */
  readonly targets: readonly string[];
  /** The stacks to play, combined (`--stack postgres,mongo`). */
  readonly stack?: readonly string[];
  /** A tag expression added to the stacks' filter. */
  readonly tags?: string;
  /** The Cucumber profiles to read in place of the default one. */
  readonly profile?: string;
  /** Plays the stack without its filter, to tell how far the migration is. */
  readonly allScenarios: boolean;
  readonly noServe: boolean;
  /** The port of the served report, over the user's setting. */
  readonly port?: string;
  readonly open: boolean;
  /** Keeps the environment for the next runs, and reuses it when it is the right one. */
  readonly reuseEnv: boolean;
  readonly fresh: boolean;
  /** Notes what each step touches, declared or not. */
  readonly observe: boolean;

  constructor(line: CommandLine, place: RunPlace = { env: process.env, stdoutIsTerminal: process.stdout.isTTY === true }) {
    this.sources = projectSourcesOf(line);
    this.routes = routeOptionsOf(line);
    this.targets = line.positionals;
    this.stack = stackNamesOf(line.value('--stack'));
    this.tags = line.value('--tags');
    this.profile = line.value('--profile');
    this.allScenarios = line.has('--all-scenarios');
    this.noServe = writesReportOnly(line, place.env, place.stdoutIsTerminal);
    this.port = line.value('--port');
    this.open = line.has('--open');
    this.reuseEnv = line.has('--reuse-env');
    this.fresh = line.has('--fresh');
    this.observe = line.has('--observe');
  }
}
