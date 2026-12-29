import type { CommandLine } from '../command-line/command-line';
import { ANALYSED_SOURCES, combined, projectSourcesOf, REPORTS, ROOT, ROUTES, routeOptionsOf, type ProjectSources, type RouteOptions } from '../command-line/project-options';

export const BACKFILL_SPECIFICATION = combined(ROOT, ANALYSED_SOURCES, REPORTS, ROUTES, { flags: [], values: ['--since'] });
export const PUBLISH_SPECIFICATION = combined(ROOT, REPORTS, { flags: ['--pages', '--no-pages'], values: ['--same-project'] });
export const COLLECT_SPECIFICATION = combined({ flags: [], values: ['--into'] });

export class HistoryOptions {
  readonly sources: ProjectSources;
  readonly routes: RouteOptions;
  /** How many days back `backfill` rebuilds. */
  readonly since?: string;

  /** An address `publish` makes the project's own: said by a person who knows that it is the same project. */
  readonly sameProjectAt?: string;

  /** Whether `publish` sends the report's pages; none, the repository's own choice holds. */
  readonly pages?: boolean | 'contradiction';

  constructor(line: CommandLine) {
    this.sources = projectSourcesOf(line);
    this.routes = routeOptionsOf(line);
    this.since = line.value('--since');
    const address = line.value('--same-project');
    if (address !== undefined) this.sameProjectAt = address;
    if (line.has('--pages')) this.pages = line.has('--no-pages') ? 'contradiction' : true;
    else if (line.has('--no-pages')) this.pages = false;
  }
}
