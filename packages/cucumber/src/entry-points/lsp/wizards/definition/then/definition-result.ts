import { fileURLToPath } from 'node:url';
import type { Translator } from '../../../../../i18n';
import type { ThenSpec } from '../../../../../authoring/templates/definition-source';
import { specifierFrom } from '../../../../../authoring/source/registration';
import { LIBRARY, type DefinitionContext, type Shaped } from '../definition-context';
import type { EditorProject, ResolvedStep, StepMatchFound } from '../../../workspace/editor-project';
import type { AskedStep } from '../../wizard-walk';
import { useCaseOption } from '../use-case-option';
import { actorWhoPlays } from '../../../workspace/step-actors';

type ResultPhrase = Pick<ThenSpec, 'keyword' | 'pattern' | 'slots'>;

/** Several use cases the actor played before the step are each a possible reading: the author chooses, the step cannot. */
export function resultShaped(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, phrase: ResultPhrase, translate: Translator): Shaped {
  const useCase = useCaseAsked(ask, project, useCasesReadableAt(project, context), translate);
  const site = useCase === undefined ? undefined : project.useCaseSite(useCase);
  return {
    spec: { ...phrase, operation: 'Result', ...(useCase === undefined ? {} : { resultOf: useCase }) },
    imports: (file, source) => [{ name: 'Then', specifier: LIBRARY }, ...(useCase === undefined || site === undefined ? [] : [{ name: useCase, specifier: specifierFrom(file, site.file, source) }])],
  };
}

function useCaseAsked(ask: (step: AskedStep) => string, project: EditorProject, readable: readonly string[], translate: Translator): string | undefined {
  if (readable.length < 2) return readable[0];
  return ask({
    kind: 'choice',
    id: 'resultOf',
    label: translate('editor.wizard.definition.resultOf.label'),
    question: translate('editor.wizard.definition.resultOf.question'),
    sections: [{ options: readable.flatMap((name) => project.action(name) ?? []).map(useCaseOption) }],
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.resultOf.recall', { useCase: told }),
  });
}

/**
 * The run reads the result for the first actor the phrase names, among what that actor played: an actor a When only
 * names, on whose behalf another acts, played nothing. Without an actor told apart in the step, every use case counts.
 */
function useCasesReadableAt(project: EditorProject, context: DefinitionContext): string[] {
  const steps = project.stepsOf(fileURLToPath(context.feature.uri), context.feature.text);
  const step = steps.find((candidate) => candidate.line === context.feature.line);
  if (step === undefined) return [];
  const acts = steps
    .filter((candidate) => candidate.role === 'action' && candidate.blockLine === step.blockLine && candidate.line < step.line)
    .flatMap((act) => act.played.flatMap(({ matches }) => matches.flatMap((match) => actPlayedBy(project, match))));
  const reader = firstActorNamedIn(project, step, steps);
  const read = acts.filter((act) => reader === undefined || act.actor === reader).map((act) => act.useCase);
  return [...new Set(read)].filter((name) => project.useCaseSite(name) !== undefined && project.action(name) !== undefined);
}

function firstActorNamedIn(project: EditorProject, step: ResolvedStep, steps: readonly ResolvedStep[]): string | undefined {
  const mention = project.mentionsIn(step, steps)[0];
  return mention === undefined ? undefined : step.text.slice(mention.start - step.textStart, mention.end - step.textStart);
}

function actPlayedBy(project: EditorProject, match: StepMatchFound): { useCase: string; actor: string | undefined }[] {
  const { performs } = match.declaration;
  return performs === undefined ? [] : [{ useCase: performs, actor: actorWhoPlays(match, (typeName) => project.isActorType(typeName)) }];
}
