import type { CommandLine } from '../command-line/command-line';
import { ANALYSED_SOURCES, combined, projectSourcesOf, REPORTS, ROOT, type ProjectSources } from '../command-line/project-options';

export const CHECK_SPECIFICATION = combined(ROOT, ANALYSED_SOURCES, REPORTS, { flags: ['--strict'], values: [] });
export const MATRIX_SPECIFICATION = combined(ROOT, ANALYSED_SOURCES);

export class CheckOptions {
  readonly sources: ProjectSources;
  readonly strict: boolean;

  constructor(line: CommandLine) {
    this.sources = projectSourcesOf(line);
    this.strict = line.has('--strict');
  }
}

export class MatrixOptions {
  readonly sources: ProjectSources;

  constructor(line: CommandLine) {
    this.sources = projectSourcesOf(line);
  }
}
