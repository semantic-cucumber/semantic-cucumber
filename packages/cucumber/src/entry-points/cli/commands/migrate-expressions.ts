import { EXIT_CODE, type ExitCode } from '../exit-code';
import type { MessageKey, Translate } from '../../../i18n';
import {
  convertibleCount,
  planExpressionMigration,
  writeExpressionMigration,
  type FileExpressions,
  type StepExpression,
} from '../codemod/step-expressions/expression-migration';
import type { Prompter } from '../generate/questions';
import { describeError } from '../generate/command';
import type { CommandLine } from '../command-line/command-line';
import { combined, ROOT } from '../command-line/project-options';

export const MIGRATE_EXPRESSIONS_SPECIFICATION = combined(ROOT, { flags: ['--dry-run', '--yes'], values: [] });

export class MigrateExpressionsOptions {
  readonly root: string;
  readonly dryRun: boolean;
  /** Outside a terminal, the only way to write: a script or an agent never rewrites code by accident. */
  readonly yes: boolean;

  constructor(line: CommandLine) {
    this.root = line.value('--root') ?? process.cwd();
    this.dryRun = line.has('--dry-run');
    this.yes = line.has('--yes');
  }
}

interface Output {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

/**
 * `migrate-expressions`: shows every step written as a regular expression, the Cucumber expression it
 * becomes or why it stays, then writes once confirmed — one question for the whole plan, since a
 * question per step ends up answered without being read.
 */
export async function migrateExpressions(
  options: MigrateExpressionsOptions,
  console: Output,
  translate: Translate<MessageKey>,
  prompter: (() => Promise<Prompter>) | undefined,
): Promise<ExitCode> {
  const plan = planExpressionMigration(options.root);
  if (plan.length === 0) {
    console.out(translate('expressions.nothing'));
    return 0;
  }
  console.out(describePlan(plan, translate));

  const count = convertibleCount(plan);
  if (count === 0 || options.dryRun) return 0;
  if (!options.yes) {
    if (prompter === undefined) {
      // Asked to write and writing nothing is a failure a script must see, not a success.
      console.err(translate('expressions.notWritten'));
      return EXIT_CODE.refused;
    }
    const asked = await openedPrompter(prompter, options.root, console, translate);
    if (asked === undefined) return EXIT_CODE.refused;
    if (!(await asked.confirm(translate('expressions.ask.write', { count }), true))) {
      console.out(translate('expressions.nothingWritten'));
      return 0;
    }
  }
  writeExpressionMigration(options.root, plan);
  console.out(translate('expressions.written', { count }));
  return 0;
}

async function openedPrompter(
  prompter: () => Promise<Prompter>,
  root: string,
  console: Output,
  translate: Translate<MessageKey>,
): Promise<Prompter | undefined> {
  try {
    return await prompter();
  } catch (error) {
    const message = describeError(error, translate, root);
    if (message === undefined) throw error;
    console.err(message);
    return undefined;
  }
}

export function describePlan(plan: readonly FileExpressions[], translate: Translate<MessageKey>): string {
  const steps = plan.flatMap((file) => file.steps);
  const converted = steps.filter((step) => step.converted).length;
  const lines = [translate('expressions.header', { converted, kept: steps.length - converted })];
  for (const file of plan) {
    lines.push(`  ${file.file}`);
    for (const step of file.steps) lines.push(...describeStep(step, translate));
  }
  return `${lines.join('\n')}\n`;
}

function describeStep(step: StepExpression, translate: Translate<MessageKey>): string[] {
  const head = `    ${String(step.line).padStart(4)}  ${step.regex}`;
  if (!step.converted) {
    return [`${head}`, `          ${translate(`expressions.kept.${step.reason}`, { detail: step.detail ?? '' })}`];
  }
  return [head, `       →  ${step.expression}`];
}
