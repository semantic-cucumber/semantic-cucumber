import type { ActionDeclaration } from '../../analysis/declarations/actions';
import type { StepDeclaration } from '../../analysis/declarations/step-declarations';
import type { StepOccurrence } from '../../analysis/sources/feature-corpus';
import type { phraseSlots } from '../../analysis/phrases/matcher';
import { composeAction, type SemanticFacts, type SemanticOperation } from '../../vocabulary/steps/convention';
import { resolveEventUseCase } from '../events/event-use-case';
import { triggerChoicesOf } from '../triggers/trigger-choice';
import { absorb, designatedActorOf, type ModelInProgress } from './model-in-progress';
import { derivedLabel, shownScopeLabel } from './step-labels';

/** The label corpora gave `AuthenticatedBy('…', 'no credentials')`, so that a 401 case keeps its name when migrated. */
const SIGNED_OUT = 'no credentials';

/** A semantic step as its phrase read it: the definition, the step, and the values its placeholders took. */
export interface SemanticReading {
  readonly declaration: StepDeclaration;
  readonly occurrence: StepOccurrence;
  readonly slots: ReturnType<typeof phraseSlots>;
  readonly values: readonly string[];
  readonly facts: SemanticFacts;
}

/** What the corpus declares that a step names by reference: its use cases, its actor properties, its events. */
export interface CorpusNames {
  readonly actions: readonly ActionDeclaration[];
  readonly actionByName: ReadonlyMap<string, ActionDeclaration>;
  readonly factByRef: ReadonlyMap<string, string>;
  readonly eventByRef: ReadonlyMap<string, string>;
}

type OperationRecorder = (model: ModelInProgress, reading: SemanticReading, names: CorpusNames) => void;

/** What a step of each operation adds to its scenario's model, beyond the actor and the action it plays. */
export const OPERATION_RECORDERS: Partial<Record<SemanticOperation, OperationRecorder>> = {
  HttpStatus: recordHttpStatus,
  EventReceived: recordEventReceived,
  ActorHasRoles: recordRoles,
  ActorHasAccessToScope: recordAccess,
  ResourceInScope: recordResourceScope,
  ActorProperty: recordActorProperty,
  ActorSignedOut: (model, { facts }) => recordAuthentication(model, facts, SIGNED_OUT),
  ActorHasInvalidCredentials: (model, { declaration, facts }) => recordAuthentication(model, facts, declaration.authLabel ?? derivedLabel(declaration.pattern)),
};

/** The actor and the action a step plays, and the trigger it chooses of a use case several endpoints serve. */
export function recordPlayedAction(model: ModelInProgress, { declaration, occurrence, slots, values, facts }: SemanticReading, names: CorpusNames): void {
  const namedAction = declaration.performs === undefined ? undefined : names.actionByName.get(declaration.performs);
  // A use case's description is a name, not a route: normalised, « Open the B2B webform » would read « :id ».
  const action = namedAction?.description ?? (declaration.role === 'outcome' ? undefined : composeAction(facts));
  absorb(model, facts, action);
  if (namedAction?.triggers === undefined) return;
  const valueOf = (placeholder: string): string | undefined => values[slots.findIndex((slot) => slot.name === placeholder)];
  const { choices, refusal } = triggerChoicesOf(namedAction, declaration, valueOf, occurrence.line);
  model.triggerChoices.push(...choices);
  model.triggerRefusal ??= refusal;
}

// The status code is the captured number, so a 403 reaches the report without relying on an `{outcome}` parameter.
function recordHttpStatus(model: ModelInProgress, { slots, values }: SemanticReading): void {
  const named = slots.findIndex((slot) => slot.name === 'status' || slot.name === 'outcome' || slot.typeName === 'int');
  const status = named !== -1 ? values[named] : values.find((value) => /^\d+$/.test(value));
  if (status !== undefined) model.outcomes.add(status);
}

function recordEventReceived(model: ModelInProgress, { declaration, occurrence }: SemanticReading, { actions, eventByRef }: CorpusNames): void {
  const id = declaration.receives === undefined ? undefined : eventByRef.get(declaration.receives);
  if (id !== undefined) model.events.add(id);
  const resolution = resolveEventUseCase(occurrence.useCaseTag, occurrence.scenarioLine, id, actions, (message) => eventByRef.get(message));
  if ('useCase' in resolution) {
    model.actions.add(resolution.useCase.description);
    model.triggered.add(resolution.useCase.description);
  } else {
    model.useCaseRefusal ??= resolution.refusal;
  }
}

function recordRoles(model: ModelInProgress, { declaration, facts }: SemanticReading): void {
  if (declaration.roleLabels === undefined) return;
  const actor = designatedActorOf(facts);
  if (actor === undefined) return;
  // Replaced, as the run replaces them: a scenario withdrawing the Background's roles is refused without them.
  model.rolesByActor.set(actor, declaration.roleLabels);
}

function recordAccess(model: ModelInProgress, { declaration, facts }: SemanticReading): void {
  const actor = designatedActorOf(facts);
  const label = shownScopeLabel(declaration);
  if (actor === undefined || label === undefined) return;
  addActorLabel(model.accessByActor, actor, label);
}

function recordResourceScope(model: ModelInProgress, { declaration }: SemanticReading): void {
  model.resourceScopeExplicit = true;
  const label = shownScopeLabel(declaration);
  if (label !== undefined) model.resourceScope.add(label);
}

function recordActorProperty(model: ModelInProgress, { declaration, facts }: SemanticReading, { factByRef }: CorpusNames): void {
  const actor = designatedActorOf(facts);
  const label = declaration.propertyName ?? (declaration.propertyRef === undefined ? undefined : factByRef.get(declaration.propertyRef));
  if (actor !== undefined && label !== undefined) addActorLabel(model.factsByActor, actor, label);
}

function recordAuthentication(model: ModelInProgress, facts: SemanticFacts, label: string): void {
  const actor = designatedActorOf(facts);
  if (actor !== undefined) addActorLabel(model.authenticationsByActor, actor, label);
}

function addActorLabel(labelsByActor: Map<string, Set<string>>, actor: string, label: string): void {
  labelsByActor.set(actor, (labelsByActor.get(actor) ?? new Set()).add(label));
}
