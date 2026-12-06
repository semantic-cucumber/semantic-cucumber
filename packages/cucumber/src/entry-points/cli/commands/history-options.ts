import type { CommandLine } from '../command-line/command-line';
import { ANALYSED_SOURCES, combined, projectSourcesOf, REPORTS, ROOT, ROUTES, routeOptionsOf, type ProjectSources, type RouteOptions } from '../command-line/project-options';

export const BACKFILL_SPECIFICATION = combined(ROOT, ANALYSED_SOURCES, REPORTS, ROUTES, { flags: [], values: ['--since'] });
export const PUBLISH_SPECIFICATION = combined(ROOT, REPORTS);
export const COLLECT_SPECIFICATION = combined({ flags: [], values: ['--into'] });

export class HistoryOptions {
  readonly sources: ProjectSources;
  readonly routes: RouteOptions;
  /** How many days back `backfill` rebuilds. */
  readonly since?: string;

  constructor(line: CommandLine) {
    this.sources = projectSourcesOf(line);
    this.routes = routeOptionsOf(line);
    this.since = line.value('--since');
  }
}
