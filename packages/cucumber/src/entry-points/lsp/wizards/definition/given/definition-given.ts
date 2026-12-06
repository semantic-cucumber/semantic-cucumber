import type { Translator } from '../../../../../i18n';
import type { DefinitionSpec, GivenSpec } from '../../../../../authoring/templates/definition-source';
import { phrasePattern } from '../../../../../authoring/planning/phrase-inference';
import { specifierFrom } from '../../../../../authoring/source/registration';
import { LIBRARY, type DefinitionContext, type Shaped } from '../definition-context';
import { observedCallShaped } from '../definition-observed-call';
import { systemImports, touchingSystem } from '../definition-systems';
import type { EditorProject } from '../../../workspace/editor-project';
import { accessToScope, actorFact, presentation, resourceInScope, type ActorFactIntent } from './given-actor';
import { givenIntentStep, STATE_INTENTS, type GivenIntentId, type StateIntentId } from './given-intents';
import { PendingFacets, stateFacets } from './given-state';
import { Pending, type AskedStep, type Sketch } from '../../wizard-walk';
import { stepPhrase } from '../step-phrase';

/** What the author wants to do: set a fact up in the systems, or say something of an actor. */
export function givenShaped(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, sketchOf: (spec: DefinitionSpec) => Sketch, translate: Translator): Shaped {
  if (context.observedCall !== undefined) return observedCallShaped(ask, project, context, context.observedCall, translate);
  const intent = ask(givenIntentStep(project, context.stepText, translate)) as GivenIntentId;
  if (STATE_INTENTS.has(intent)) return factSetUp(intent as StateIntentId, ask, project, context, sketchOf, translate);
  switch (intent) {
    case 'declareActor':
      return presentation(ask, project, context, translate);
    case 'scope':
      return accessToScope(ask, project, context, translate);
    case 'resource':
      return resourceInScope(ask, project, context, translate);
    default:
      return actorFact(intent as ActorFactIntent, ask, project, context, translate);
  }
}

/** A fact set up in one system or more, each facet prepared as asked, previewed as it takes shape. */
function factSetUp(intent: StateIntentId, ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, sketchOf: (spec: DefinitionSpec) => Sketch, translate: Translator): Shaped {
  const phrase = stepPhrase(project, context);
  const base = { keyword: 'Given', operation: 'State', pattern: phrasePattern(phrase), slots: phrase.slots } as const;
  try {
    const { facets, declares } = stateFacets(intent, context.stepText, phrase.slots.map((slot) => ({ name: slot.name, written: slot.value })), project, ask, translate);
    const spec: GivenSpec = { ...base, facets };
    const systems = [...new Set(facets.map((facet) => facet.expression.split('.')[0]))].flatMap((root) => project.systems.filter((system) => system.variable === root));
    return {
      spec,
      ...(systems[0] === undefined ? {} : { relation: touchingSystem(project, systems[0], translate) }),
      ...(declares.length === 0 ? {} : { declaresSystems: declares }),
      imports: (file, source) => [
        { name: 'Given', specifier: LIBRARY },
        ...systemImports(systems, file, source),
        ...declares.map((declared) => ({ name: declared.variable, specifier: specifierFrom(file, declared.file, source) })),
      ],
    };
  } catch (pending) {
    throw pending instanceof PendingFacets ? new Pending(pending.step, sketchOf({ ...base, facets: pending.facets })) : pending;
  }
}
