import { Actor } from '../../actors/actor';
import { authenticationOf } from '../../actors/authentication';
import { writtenNameOf, type SemanticOperation } from '../../../vocabulary/steps/convention';
import { currentObservation } from '../../observation/current-observation';
import { incomingEventForReaction } from '../../systems/event-transport';
import type { ScenarioUseCaseTag, UseCaseTagDependencies } from '../../use-cases/use-case-tag-gate';
import { choosingWay, type WayAlternatives, type WayDependencies } from '../ways';
import { namedArgument, PhraseStep, type StepBody, type StepInput } from '../phrase-step';
import { FactFacets } from '../../fact-checks/facets';
import { FactChecks } from '../../fact-checks/fact-checks';
import { type Callback, refuseCallback, takeCallback, takingNamed } from './callbacks';
import { describedUseCase, lastPlayedByAnyOf, performedBy } from '../../actors/performed-acts';
import { actorsPresentIn } from '../../actors/actor-parameter';
import { isLibraryOutcome, refuseResultWithoutOf, refuseStatusCallback, ResultCheck } from '../result-check';
import { type FactOperation } from './phrase-chains';
import { expectedRefusals, stoppingAtRefusal } from '../../front/access-denied';
import { checksChained, demandingAnActor, refuseComputedLabel, refuseComputedList, requireLabel } from './refusals';
import { browserIsBody } from './browser-conditions';
import { applyingRoles, establishing, grantingScope, placingResources, requireActorProperty, requireOneScope, takeScopeLabel, targetingResources } from './scopes-and-resources';

export interface Body {
  readonly code: StepBody;
  /** How long the step may run, its budget: Cucumber's timeout must leave it the time. */
  readonly lasts?: number;
  readonly ways?: WayAlternatives;
  /** A fact declared alone, whose systems `.applyIn` names. */
  readonly facets?: FactFacets;
  /** A fact checked in the systems its verbs name. */
  readonly checks?: FactChecks;
  /** The result of a use case, which `.of` names. */
  readonly result?: ResultCheck;
}

/**
 * What the step does with the Gherkin's input, built from the operation's arguments. Everything that
 * is for the library — labels, lists, systems, markers, the callback itself — is taken out of
 * `passed`: what is left is the phrase and Cucumber's step options.
 */
/** What an operation's body is built from. Each builder takes its own arguments out of `passed`: what is left goes to Cucumber. */
export interface BodyRequest {
  readonly operation: SemanticOperation;
  readonly step: PhraseStep;
  readonly passed: unknown[];
  readonly ways: WayDependencies | undefined;
  readonly useCaseTag: UseCaseTagDependencies | undefined;
}

const BODY_BUILDERS: Record<SemanticOperation, (request: BodyRequest) => Body> = {
  ActorPerforms: actorActsBody,
  ActorInteractsWithUI: actorActsBody,
  ActorHasInvalidCredentials: invalidCredentialsBody,
  ResourceInScope: resourceInScopeBody,
  ActorSignedIn: (request) => authenticationBody(request, 'ActorSignedIn'),
  ActorSignedOut: (request) => authenticationBody(request, 'ActorSignedOut'),
  ActorHasRoles: rolesBody,
  ActorHasAccessToScope: accessToScopeBody,
  ActorProperty: actorPropertyBody,
  BrowserIs: browserIsBody,
  State: stateBody,
  Fact: factBody,
  MessageReceived: eventReceivedBody,
  ActorIs: ({ passed, operation }) => ({ code: demandingAnActor(takingNamed(takeCallback(passed, operation))) }),
  HttpStatus: httpStatusBody,
  Result: resultBody,
};

export function stepBody(request: BodyRequest): Body {
  return BODY_BUILDERS[request.operation](request);
}

function actorActsBody({ passed, operation, step, ways }: BodyRequest): Body {
  const code = takeCallback(passed, operation);
  // The default way's name, a literal in 2nd position, is for us: Cucumber would take it for step options.
  const defaultLabel = passed.length >= 2 && typeof passed[1] === 'string' ? (passed.splice(1, 1)[0] as string) : undefined;
  const chosen = choosingWay(takingNamed(code) as Callback, { pattern: step.phrase.source, operation: writtenNameOf(operation) }, ways, 1, defaultLabel);
  const stopping = stoppingAtRefusal(chosen.code as StepBody, (input) => {
    chosen.leftUnplayed();
    expectedRefusals.noteCutStep(step.phrase.source);
    input.attachmentRead?.();
  }, () => expectedRefusals.notePlayedStep(step.phrase.source));
  return { code: targetingResources(step, stopping as StepBody), ways: chosen.ways };
}

function invalidCredentialsBody({ passed, operation, step }: BodyRequest): Body {
  requireLabel(passed, operation);
  refuseComputedLabel(passed, operation);
  const [label] = passed.splice(1, 1);
  return { code: invalidatingCredentials(takingNamed(takeCallback(passed, operation)), step, label as string) };
}

function resourceInScopeBody({ passed, step }: BodyRequest): Body {
  if (!declaresFactAlone(passed, 'ResourceInScope')) throw systemsByApplyIn(step);
  const label = passed.length === 2 ? takeFactScopeLabel(passed) : undefined;
  const scopeSlot = requireOneScope(step, label);
  const facets = factFacets(step);
  return { code: placingResources(step, facets, label, scopeSlot), facets };
}

function authenticationBody({ passed, step }: BodyRequest, operation: 'ActorSignedIn' | 'ActorSignedOut'): Body {
  refuseCallback(passed, operation);
  return { code: changingAuthentication(step, operation) };
}

function rolesBody({ passed, operation, step }: BodyRequest): Body {
  if (passed.length >= 3 || Array.isArray(passed[1])) {
    refuseComputedList(passed, operation);
    const roles = passed.splice(1, 1)[0] as readonly string[];
    // Without a callback the library applies the roles itself: the list read for the report is the only source.
    if (typeof passed[passed.length - 1] !== 'function') return { code: applyingRoles(step, roles) };
  }
  return { code: takingNamed(takeCallback(passed, operation)) };
}

function accessToScopeBody({ passed, operation, step }: BodyRequest): Body {
  const label = takeScopeLabel(passed, operation);
  const scopeSlot = requireOneScope(step, label);
  return { code: grantingScope(step, takingNamed(takeCallback(passed, operation)), label, scopeSlot) };
}

function actorPropertyBody({ passed, step }: BodyRequest): Body {
  const property = requireActorProperty(passed);
  passed.splice(1, 1);
  return { code: establishing(step, property) };
}

function stateBody({ passed, step }: BodyRequest): Body {
  if (!declaresFactAlone(passed, 'State')) throw stateByApplyIn(step);
  const facets = factFacets(step);
  return { code: async function (this: unknown, input: StepInput) { await facets.applyAll(this, input); }, facets };
}

function factBody({ passed, step }: BodyRequest): Body {
  if (passed.length > 1) throw checksChained(step);
  const checks = new FactChecks(`${step.operation}('${step.phrase.source}')`);
  step.checkAtCompile(() => checks.requireOne());
  return {
    code: async function (this: unknown, input: StepInput) {
      await checks.checkAll(this, input);
    },
    checks,
  };
}

function eventReceivedBody({ passed, operation, useCaseTag }: BodyRequest): Body {
  useCaseTag?.install();
  return { code: reacting(takeCallback(passed, operation), useCaseTag?.gate) };
}

function httpStatusBody({ passed, step }: BodyRequest): Body {
  if (typeof passed[passed.length - 1] === 'function') throw refuseStatusCallback(step);
  step.checkAtCompile(() => {
    if (statusSlotOf(step) === '') throw statusUnnamed(step);
  });
  return { code: assertingHttpStatus(step) };
}

function resultBody({ passed, step }: BodyRequest): Body {
  if (isLibraryOutcome(passed[passed.length - 1])) return { code: takingNamed(passed.pop() as Callback) };
  if (passed.length > 1) throw refuseResultWithoutOf(step);
  step.requireAtMostOneActor();
  const result = new ResultCheck(step);
  step.checkAtCompile(() => result.requireOf());
  return {
    code: function (this: unknown, input: StepInput) {
      return result.verify(this, input);
    },
    result,
  };
}

/**
 * The fact alone, without a system: `Given.Fact(phrase)`, `Given.ResourceInScope(phrase, scope?)`. Its systems
 * come by `.applyIn`. A callback anywhere means the short form, whose errors stay its own.
 */
function declaresFactAlone(passed: readonly unknown[], operation: FactOperation): boolean {
  if (passed.length === 1) return true;
  return operation === 'ResourceInScope' && passed.length === 2 && typeof passed[1] === 'string';
}

/** The facets of a fact declared alone: none by the first scenario, and the phrase would do nothing. */
function factFacets(step: PhraseStep): FactFacets {
  const facets = new FactFacets(`${step.operation}('${step.phrase.source}')`);
  step.checkAtCompile(() => facets.requireOne());
  return facets;
}

/** The literal scope label of a `ResourceInScope` declared alone, its 2nd argument. */
function takeFactScopeLabel(passed: unknown[]): string {
  return passed.splice(1, 1)[0] as string;
}

/** One form only: a fact may live in several systems, and `.applyIn` names each of them. */
function stateByApplyIn(step: PhraseStep): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}', …) names its systems by .applyIn: ` +
      `${step.operation}('${step.phrase.source}').applyIn(system, (system, { … }) => …).`,
  );
}

/** One form only: a resource may live in several systems, and `.applyIn` names each of them. */
function systemsByApplyIn(step: PhraseStep): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}', …) names its systems by .applyIn: ` +
      "Given.ResourceInScope('…', scope?).applyIn(system, (system, { … }) => …).",
  );
}

/**
 * Wraps a `When.MessageReceived` callback: the incoming event first, then the named object, and a refusal if it
 * sent nothing.
 */
function reacting(code: Callback, useCaseTag: ScenarioUseCaseTag | undefined): StepBody {
  return async function (this: unknown, input: StepInput): Promise<void> {
    const incoming = incomingEventForReaction(() => useCaseTag?.refuseTwoUseCases());

    await code.call(this, incoming, namedArgument(input));

    // A callback that delivers nothing would tell the report nothing and record no fact.
    if (!incoming.used) throw incomingEventUnused();

    // The published message joins the scenario's observation, captured during the `When` and
    // collected by the `After` with its feature|scenario key, exactly like the seed.
    for (const received of incoming.received) currentObservation.recordReceivedEvent(received);
  };
}

function incomingEventUnused(): Error {
  return new Error(
    // night-review:start message-rename
    'The When.MessageReceived callback must deliver a message: ' +
      '(incoming, { …placeholders }) => incoming.deliver(message, payload). Without it, no fact ' +
      'is recorded and the report cannot name the message.',
    // night-review:end
  );
}

function assertingHttpStatus(step: PhraseStep): StepBody {
  return function (this: unknown, input: StepInput): undefined {
    const actor = step.actorOf(input.values) as Actor | undefined;
    const act = actor === undefined ? lastPlayedByAnyOf(actorsPresentIn(this)) : performedBy(actor).last();
    const expected = Number(input.values[statusSlotOf(step)]);
    const actual = (act.result as { status?: unknown } | null | undefined)?.status;
    if (Number(actual) !== expected) {
      throw new Error(`Expected HTTP status ${expected}, got ${String(actual)} (the result of ${describedUseCase(act.useCase)}, played by "${act.actorName}").`);
    }
    return undefined;
  };
}

function statusUnnamed(step: PhraseStep): Error {
  return new Error(
    `Step.HttpStatus('${step.phrase.source}') names no status to compare. Write the status as a placeholder of the ` +
      "phrase, as in '{actor} receives {status:int}'.",
  );
}

/** The placeholder named `status` or `outcome`, otherwise the one that is not the actor. */
function statusSlotOf(step: PhraseStep): string {
  const actors = new Set(step.actorSlots());
  return (
    step.slotNames.find((name) => name === 'status' || name === 'outcome') ??
    step.slotNames.find((name) => !actors.has(name)) ??
    ''
  );
}

/**
 * The corpus callback corrupts the credentials; the lib records why, so that each act the run
 * measures carries the reason — the matrix sub-column is observed, not inferred from the phrase.
 */
function invalidatingCredentials(damage: StepBody, step: PhraseStep, reason: string): StepBody {
  return async function (this: unknown, input: StepInput): Promise<unknown> {
    const result = await damage.call(this, input);
    authenticationOf(step.actorOf(input.values) as Actor).invalidate(reason);
    return result;
  };
}

function changingAuthentication(step: PhraseStep, operation: 'ActorSignedIn' | 'ActorSignedOut'): StepBody {
  return function (this: unknown, input: StepInput): void {
    const authentication = authenticationOf(step.actorOf(input.values) as Actor);
    if (operation === 'ActorSignedIn') authentication.signIn();
    else authentication.signOut();
  };
}
