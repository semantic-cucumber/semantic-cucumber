import { inferPhraseAmong, type InferredPhrase } from '../../../../authoring/planning/phrase-inference';
import type { EditorProject } from '../../workspace/editor-project';
import { actorsNamedInStep } from '../../workspace/step-actors';
import type { DefinitionContext } from './definition-context';

export function stepPhrase(project: EditorProject, context: DefinitionContext): InferredPhrase {
  return inferPhraseAmong(context.stepText, actorsNamedInStep(context.stepText, project.actorTypes, context.introduced));
}
