import type { CommandLine } from '../command-line/command-line';
import { ANALYSED_SOURCES, combined, projectSourcesOf, REPORTS, ROOT, ROUTES, routeOptionsOf, type ProjectSources, type RouteOptions } from '../command-line/project-options';

// The served page shows the run of reference: a trace named is shown on a page written apart.
export const REPORT_SPECIFICATION = combined(ROOT, ANALYSED_SOURCES, REPORTS, ROUTES, { flags: ['--analyse', '--execution', '--open'], values: ['--from-run', '--out', '--port'], companions: { '--from-run': '--out' } });
export const SERVE_SPECIFICATION = combined(ROOT, { flags: ['--open'], values: [] });
export const MODEL_SPECIFICATION = combined(ROOT, ANALYSED_SOURCES, REPORTS, ROUTES, { flags: [], values: ['--from-run', '--out'] });
export const LINK_SPECIFICATION = combined({ flags: ['--pretty'], values: [] });

export class ReportOptions {
  readonly sources: ProjectSources;
  readonly routes: RouteOptions;
  /** A run's trace (.json) to replay into an execution report. */
  readonly fromRun?: string;
  readonly out?: string;
  readonly open: boolean;
  /** The port of the served report, over the user's setting. */
  readonly port?: string;
  /** Opens a view directly, skipping the project's home. */
  readonly analyse: boolean;
  readonly execution: boolean;

  constructor(line: CommandLine) {
    this.sources = projectSourcesOf(line);
    this.routes = routeOptionsOf(line);
    this.fromRun = line.value('--from-run');
    this.out = line.value('--out');
    this.open = line.has('--open');
    this.port = line.value('--port');
    this.analyse = line.has('--analyse');
    this.execution = line.has('--execution');
  }
}

export class ServeOptions {
  readonly sources: ProjectSources;
  readonly open: boolean;
  /** The page to serve. */
  readonly file?: string;

  constructor(line: CommandLine) {
    this.sources = projectSourcesOf(line);
    this.open = line.has('--open');
    this.file = line.positionals[0];
  }
}

export class ModelOptions {
  readonly sources: ProjectSources;
  readonly routes: RouteOptions;
  readonly fromRun?: string;
  readonly out?: string;

  constructor(line: CommandLine) {
    this.sources = projectSourcesOf(line);
    this.routes = routeOptionsOf(line);
    this.fromRun = line.value('--from-run');
    this.out = line.value('--out');
  }
}

export class LinkOptions {
  /** Readable text rather than JSON. */
  readonly pretty: boolean;
  /** The models of the services to link. */
  readonly files: readonly string[];

  constructor(line: CommandLine) {
    this.pretty = line.has('--pretty');
    this.files = line.positionals;
  }
}
