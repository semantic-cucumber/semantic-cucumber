import { EXIT_CODE, type ExitCode } from '../exit-code';
import type { MessageKey, Translate } from '../../../i18n';
import { readSemanticsLayout } from '../../../authoring/templates/layout';
import { refreshSemanticTypes, semanticTypesFileOf, type SemanticTypesDrift, type SemanticTypesRefresh } from '../generate/detection/semantic-types';
import { shownPath } from '../../../configuration/project/shown-path';
import type { CommandLine } from '../command-line/command-line';
import { ROOT } from '../command-line/project-options';

export const TYPES_SPECIFICATION = ROOT;

export class TypesOptions {
  readonly root: string;

  constructor(line: CommandLine) {
    this.root = line.value('--root') ?? process.cwd();
  }
}

interface TypesConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

/**
 * `semantic-cucumber types`: writes the generated file. Out of the help: `run`, `check` and `generate` keep it
 * in step; the command stays for the editor, which types the phrases before any run.
 */
export function runTypes(root: string, console: TypesConsole, translate: Translate<MessageKey>): ExitCode {
  const { initFile } = readSemanticsLayout(root);
  if (initFile === undefined) {
    console.err(translate('types.noInit', { root }));
    return EXIT_CODE.refused;
  }

  const refresh = refreshSemanticTypes(initFile);
  const file = shownPath(refresh.file);
  if (!refresh.changed) {
    console.out(translate('types.upToDate', { file }));
    return 0;
  }
  console.out(translate('types.written', { file, count: refresh.count }));
  return 0;
}

/**
 * What `run` and `check` did to keep the generated file in step with `init.ts`, in one line; undefined when there was
 * nothing to do. Told to run a command for a file not to be edited, the user was handed the library's plumbing.
 * A file that cannot be written does not stop the run: it types the editor, not the execution.
 */
export function refreshedSemanticTypesLine(root: string, translate: Translate<MessageKey>): string | undefined {
  const initFile = initFileUnder(root);
  if (initFile === undefined) return undefined;
  let refresh: SemanticTypesRefresh;
  try {
    refresh = refreshSemanticTypes(initFile);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return `⚠ ${translate('types.unwritable', { file: shownPath(semanticTypesFileOf(initFile)), reason })}`;
  }
  if (!refresh.changed) return undefined;
  return `✔ ${describeRefresh(shownPath(refresh.file), refresh, translate)}`;
}

/** Under `check --strict`, which writes nothing: a file that does not follow `init.ts` is a problem; undefined otherwise. */
export function semanticTypesProblem(root: string, translate: Translate<MessageKey>): string | undefined {
  const initFile = initFileUnder(root);
  if (initFile === undefined) return undefined;
  const refresh = refreshSemanticTypes(initFile, true);
  if (!refresh.changed) return undefined;
  const file = shownPath(refresh.file);
  const what = refresh.created ? translate('types.missing', { file }) : describeDrift(file, refresh.drift, translate);
  return `✖ ${what}\n  ${translate('types.runAgain')}`;
}

function initFileUnder(root: string): string | undefined {
  try {
    return readSemanticsLayout(root).initFile;
  } catch {
    return undefined;
  }
}

function describeRefresh(file: string, refresh: SemanticTypesRefresh, translate: Translate<MessageKey>): string {
  if (refresh.created) return translate('types.created', { file, count: refresh.count });
  const changes = changesOf(refresh.drift, translate);
  return changes.length === 0 ? translate('types.updatedTemplate', { file }) : translate('types.updated', { file, changes: changes.join(', ') });
}

/**
 * Why the generated file no longer follows `init.ts`: the actors added or removed, or, when none is, a file
 * written from an older template — « added: —; removed: — » said that nothing differed while something did.
 */
function describeDrift(file: string, drift: SemanticTypesDrift | undefined, translate: Translate<MessageKey>): string {
  const changes = changesOf(drift, translate);
  return changes.length === 0 ? translate('types.olderTemplate', { file }) : translate('types.behind', { file, changes: changes.join(', ') });
}

function changesOf(drift: SemanticTypesDrift | undefined, translate: Translate<MessageKey>): string[] {
  return [
    ...(drift?.missing ?? []).map((name) => translate('types.added', { name })),
    ...(drift?.stale ?? []).map((name) => translate('types.removed', { name })),
  ];
}
