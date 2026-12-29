import { isActorsAct } from '../../../vocabulary/steps/convention';
import type { MessageKey, Translate } from '../../../i18n';
import type { ResolvedStep } from '../workspace/editor-project';
import { lineRange } from '../workspace/locations';
import { DIAGNOSTIC_SOURCES, type DefinitionDiagnosticCode, type Range, type StepDiagnosticCode } from '../protocol';
import type { MisplacedActorsImport } from '../../../analysis/checks/misplaced-actors-imports';
import type { MisplacedAct } from '../../../analysis/checks/misplaced-acts';
import type { RefusalByRoute } from '../../../analysis/checks/refusal-by-route';
import type { MiswrittenPageRoute } from '../../../model/check';
import { actsOf, gesturesBesideAUseCase } from '../../../model/acts';

export interface StepDiagnostic {
  readonly range: Range;
  readonly severity: 1 | 2 | 4;
  readonly source: string;
  readonly code: StepDiagnosticCode;
  readonly message: string;
  readonly tags?: readonly 1[];
}

/** What a feature's steps tell an editor: those no definition reads or whose instant is misspelt, those several read, those still plain. */
export function stepDiagnostics(steps: readonly ResolvedStep[], translate: Translate<MessageKey>, corpus: { readonly front: boolean }): StepDiagnostic[] {
  return [...readingDiagnostics(steps, translate), ...severalActsDiagnostics(steps, translate, corpus)];
}

function severalActsDiagnostics(steps: readonly ResolvedStep[], translate: Translate<MessageKey>, corpus: { readonly front: boolean }): StepDiagnostic[] {
  const scenarios = new Map<number, ResolvedStep[]>();
  for (const step of steps) if (!step.inBackground) scenarios.set(step.blockLine, [...(scenarios.get(step.blockLine) ?? []), step]);
  return [...scenarios.values()].flatMap((scenario) => {
    const played = { gherkin: scenario.map((step) => ({ ...step, ...declaredActOf(step) })) };
    const acts = actsOf(played, corpus);
    // On a front, the gestures beside a use case are what to rewrite, before it or after it.
    const besideAUseCase = gesturesBesideAUseCase(played, corpus) !== undefined;
    const warned = besideAUseCase ? acts.filter((act) => isActorsAct(act.operation) && act.performs === undefined) : acts.slice(1);
    // No Given plays a use case of the screen: a front never gets the back's remedy.
    const message = translate(besideAUseCase ? 'editor.diagnostic.gesturesBesideAUseCase' : corpus.front ? 'editor.diagnostic.severalActsOnAFront' : 'editor.diagnostic.severalActs');
    return warned.map(
      (act): StepDiagnostic => ({ range: lineRange(act.line, act.textStart, act.textEnd), severity: 2, source: DIAGNOSTIC_SOURCES.steps, code: 'severalActs', message }),
    );
  });
}

function readingDiagnostics(steps: readonly ResolvedStep[], translate: Translate<MessageKey>): StepDiagnostic[] {
  return steps.flatMap((step): StepDiagnostic[] => {
    const range = lineRange(step.line, step.textStart, step.textEnd);
    const differing = step.played.find((played) => played.text !== step.text && played.matches.length !== 1);
    // An error, the run refusing the step: the one word to fix is underlined, rather than a step said unknown.
    if (step.status === 'undefined' && step.miswrittenInstant !== undefined) {
      const { start, end, written } = step.miswrittenInstant;
      const message = translate('editor.diagnostic.miswrittenInstant', { written });
      return [{ range: lineRange(step.line, step.textStart + start, step.textStart + end), severity: 1, source: DIAGNOSTIC_SOURCES.steps, code: 'miswrittenInstant', message }];
    }
    if (step.status === 'undefined') {
      const message = differing === undefined ? translate('editor.diagnostic.undefined') : translate('editor.diagnostic.undefinedAsPlayed', { text: differing.text });
      return [{ range, severity: 2, source: DIAGNOSTIC_SOURCES.steps, code: 'undefined', message }];
    }
    if (step.status === 'ambiguous') {
      const ambiguous = step.played.find((played) => played.matches.length > 1);
      const count = ambiguous?.matches.length ?? 2;
      const message =
        differing === undefined ? translate('editor.diagnostic.ambiguous', { count }) : translate('editor.diagnostic.ambiguousAsPlayed', { count, text: differing.text });
      return [{ range, severity: 2, source: DIAGNOSTIC_SOURCES.steps, code: 'ambiguous', message }];
    }
    if (step.status === 'plain') return [{ range, severity: 4, source: DIAGNOSTIC_SOURCES.steps, code: 'plain', message: translate('editor.diagnostic.plain'), tags: [1] }];
    return [];
  });
}

function declaredActOf(step: ResolvedStep): { readonly operation?: string; readonly performs?: string } {
  const declaration = step.played[0]?.matches[0]?.declaration;
  return { ...(declaration?.operation === undefined ? {} : { operation: declaration.operation }), ...(declaration?.performs === undefined ? {} : { performs: declaration.performs }) };
}

export interface DefinitionDiagnostic {
  readonly range: Range;
  readonly severity: 1 | 2;
  readonly source: string;
  readonly code: DefinitionDiagnosticCode;
  readonly message: string;
}

/** The refusals `check` finds checked by the route alone, at their line of the file the editor shows. */
export function refusalByRouteDiagnostics(refusals: readonly RefusalByRoute[], shown: (file: string) => boolean, text: string, translate: Translate<MessageKey>): DefinitionDiagnostic[] {
  const lines = text.split('\n');
  return refusals
    .filter((refusal) => shown(refusal.file))
    .map((refusal) => ({
      range: lineRange(refusal.line - 1, 0, lines[refusal.line - 1]?.length ?? 0),
      severity: 2,
      source: DIAGNOSTIC_SOURCES.steps,
      code: 'refusalByRoute',
      message: translate('editor.diagnostic.refusalByRoute', { page: refusal.expression }),
    }));
}

/** The acts `check` finds written in a step or an exec that is not theirs, an error as `check` says. */
export function misplacedActDiagnostics(misplaced: readonly MisplacedAct[], shown: (file: string) => boolean, text: string, translate: Translate<MessageKey>): DefinitionDiagnostic[] {
  const lines = text.split('\n');
  return misplaced
    .filter((act) => shown(act.file))
    .map((act) => ({
      range: lineRange(act.line - 1, 0, lines[act.line - 1]?.length ?? 0),
      severity: 1,
      source: DIAGNOSTIC_SOURCES.steps,
      code: 'misplacedAct',
      message: translate(`editor.diagnostic.misplacedAct.${act.cause}`, { call: act.expression }),
    }));
}

/** The imports of `Actors` that `check` refuses, an error at their line. */
export function misplacedActorsImportDiagnostics(imports: readonly MisplacedActorsImport[], shown: (file: string) => boolean, text: string, translate: Translate<MessageKey>): DefinitionDiagnostic[] {
  const lines = text.split('\n');
  return imports
    .filter(({ file }) => shown(file))
    .map(({ line, names, shape, expected }) => ({
      range: lineRange(line - 1, 0, lines[line - 1]?.length ?? 0),
      severity: 1,
      source: DIAGNOSTIC_SOURCES.steps,
      code: 'misplacedActorsImport',
      message: translate(`editor.diagnostic.misplacedActorsImport.${shape}`, { names: names.join(', '), module: expected }),
    }));
}

/** The pages `check` finds written without their first `/`, at the line of their route: an error, the run refusing them. */
export function miswrittenPageRouteDiagnostics(miswritten: readonly MiswrittenPageRoute[], shown: (file: string) => boolean, text: string, translate: Translate<MessageKey>): DefinitionDiagnostic[] {
  const lines = text.split('\n');
  return miswritten
    .filter((page) => shown(page.file))
    .map((page) => ({
      range: lineRange(page.line - 1, 0, lines[page.line - 1]?.length ?? 0),
      severity: 1,
      source: DIAGNOSTIC_SOURCES.steps,
      code: 'miswrittenPageRoute',
      message:
        page.corrected === undefined
          ? translate('editor.diagnostic.miswrittenPageRoute.noPath', { page: page.page })
          : translate(page.declaresAQuery === true ? 'editor.diagnostic.miswrittenPageRoute.query' : 'editor.diagnostic.miswrittenPageRoute', { page: page.page, corrected: page.corrected }),
    }));
}

