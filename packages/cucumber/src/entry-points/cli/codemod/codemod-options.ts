import type { CommandLine } from '../command-line/command-line';
import { combined, ROOT } from '../command-line/project-options';

export const CODEMOD_SPECIFICATION = combined(ROOT, { flags: ['--dry-run'], values: [] });

export class CodemodOptions {
  readonly root: string;
  readonly dryRun: boolean;

  constructor(line: CommandLine) {
    this.root = line.value('--root') ?? process.cwd();
    this.dryRun = line.has('--dry-run');
  }
}
