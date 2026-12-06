import path from 'node:path';

/** The one name of the report page, whoever writes it. Not `report.html`: Cucumber's html formatter often takes it. */
export const REPORT_PAGE = 'semantic-report.html';

/** What a run played, scenario by scenario: the file every command after it reads. */
export const RUN_FILE = 'semantic-exec.json';
const EXECUTION_REPORT_STREAM = '.execution-report.stream';
const RUN_LOG = 'run.log';
const STACKS_FOLDER = 'stacks';
const DEFAULT_REPORTS = 'reports';

/** Where a run's files lie in its reports folder: each name written here once, whoever reads or writes the file. */
export class ReportsLayout {
  private constructor(readonly folder: string) {}

  static of(folder: string): ReportsLayout {
    return new ReportsLayout(folder);
  }

  /** The folder of a run: the command line's, else the project's, resolved from where the run works. */
  static ofRun(cwd: string, given: string | undefined, configured: string | undefined): ReportsLayout {
    return new ReportsLayout(path.resolve(cwd, given ?? configured ?? DEFAULT_REPORTS));
  }

  /** The folder where the suite's own model lives, whatever a run's command line says. */
  static ofSuite(cwd: string, configured: string | undefined): ReportsLayout {
    return ReportsLayout.ofRun(cwd, undefined, configured);
  }

  get runFile(): string {
    return path.join(this.folder, RUN_FILE);
  }

  get page(): string {
    return path.join(this.folder, REPORT_PAGE);
  }

  get stream(): string {
    return path.join(this.folder, EXECUTION_REPORT_STREAM);
  }

  /** What a stack's run printed, kept for when it did not pass. */
  get runLog(): string {
    return path.join(this.folder, RUN_LOG);
  }

  stack(names: readonly string[]): ReportsLayout {
    return new ReportsLayout(path.join(this.folder, STACKS_FOLDER, names.join('+')));
  }
}
