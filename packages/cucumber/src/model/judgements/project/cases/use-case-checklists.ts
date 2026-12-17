import type { ScenarioRun } from '../../../facts/run/execution';
import { actorContextOf, performancesOf, type ActorContext, type ScenarioModel } from '../../../scenario-model';
import { expectedCasesFor, OUTCOME_KINDS, UNREAD_ACCESS, type HttpAccess, type OutcomeKind } from '../../../../vocabulary/outcome-kind';
import type { CaseEntry, EventCaseEntry } from '../model';
import type { RunsOf } from '../run/run-reading';
import type { UseCaseIndex } from '../use-cases/use-case-index';
import { caseApplies, isDecidable, type ActionShape } from './case-applicability';
import { isCovered, scenarioProofs, strongestProof, type CaseProof } from './case-proof';
import { CaseSubjects, type PlayedSubject } from './case-subjects';
import { wayNotReplayed } from './unproven-standing';
import { eventCases } from './event-checklists';
import { classifyEventScenario, type EventCaseKind } from '../../../events/event-kind';
import { classifyUiScenario, uiCases, type UiCaseEntry, type UiCaseKind } from './ui-checklists';
import type { ActorKind } from '../../../../analysis/declarations/actor-kinds';
import { caseKindUnderScope, scenarioCases } from './scenario-cases';
import type { ScenarioScope } from './scope-reading';

type ProofOf = (key: string) => CaseProof | undefined;

interface CaseBucket {
  outcomes: Set<string>;
  facts: Set<string>;
  authentications: Set<string>;
  proofs: CaseProof[];
  scenarios: number;
  /** The ways of the scenarios the run played, but not through them. */
  waysNotPlayed: Set<string>;
  /** A scenario the run did not play at all. */
  scenarioNotPlayed: boolean;
}

/** The checklists of the use cases: the HTTP cases of each trigger, the event cases of a message, as runs prove them. */
export class UseCaseChecklists {
  private readonly subjects: CaseSubjects;

  constructor(
    private readonly models: readonly ScenarioModel[],
    private readonly index: UseCaseIndex,
    private readonly scopes: ReadonlyMap<string, ScenarioScope>,
    private readonly runsOf: RunsOf,
  ) {
    this.subjects = new CaseSubjects(index.declared);
  }

  /** The cases of every subject a scenario plays, each proved as `proofOf` says. */
  casesProvenBy(proofOf: ProofOf): Map<string, CaseEntry[]> {
    return buildCases(this.models, this.subjects, this.scopes, proofOf);
  }

  playedThrough(model: ScenarioModel, action: string, trigger: string | undefined): readonly PlayedSubject[] {
    return this.subjects.playedThrough(model, action, trigger);
  }

  httpCasesOf(name: string, cases: ReadonlyMap<string, CaseEntry[]>, judgedByARun: boolean): CaseEntry[] {
    return this.subjects.of(name).flatMap((subject) =>
      (this.index.isNeverRequested(name) ? [] : (cases.get(subject.key) ?? emptyChecklist(subject.shape, subject.access, judgedByARun))).map((entry) =>
        subject.trigger === undefined ? entry : { ...entry, trigger: subject.trigger, triggerRoutes: this.index.triggerRoutesOf(name, subject.trigger) },
      ),
    );
  }

  eventCasesOf(name: string, proofOf: ProofOf): EventCaseEntry[] | undefined {
    return this.index.isTriggeredByAMessage(name)
      ? eventCases(this.models.filter((model) => (model.triggered ?? []).includes(name)), proofOf, this.runsOf)
      : undefined;
  }

  uiCasesOf(name: string, proofOf: ProofOf, actorKinds: Readonly<Record<string, ActorKind>>): UiCaseEntry[] | undefined {
    if (!this.index.isOfTheScreen(name)) return undefined;
    const played = this.models.filter((model) => (model.actions ?? []).includes(name));
    return uiCases(played, { useCase: name, access: this.index.screenAccessOf(name), proofOf, runsOf: this.runsOf, actorKinds });
  }

  casesWithoutStatusCodeOf(model: ScenarioModel, actorKinds: Readonly<Record<string, ActorKind>>): (UiCaseKind | EventCaseKind)[] | undefined {
    const actions = model.actions ?? [];
    if (actions.length === 0 || !actions.every((name) => this.index.isNeverRequested(name))) return undefined;
    const kinds = actions.flatMap((name) =>
      this.index.isOfTheScreen(name) ? classifyUiScenario(model, this.index.screenAccessOf(name) ?? UNREAD_ACCESS, { runsOf: this.runsOf, actorKinds }) : (classifyEventScenario(model) ?? []),
    );
    return [...new Set(kinds)];
  }

  /** The expected cases these runs proved: the cases and events built again, judged by them alone. */
  coverageOn(runs: readonly ScenarioRun[], actorKinds: Readonly<Record<string, ActorKind>> = {}): { covered: number; total: number } {
    const proofOn = scenarioProofs(runs);
    const cases = this.casesProvenBy(proofOn);
    const counted = [
      ...this.index.names.flatMap((name) => this.httpCasesOf(name, cases, true).filter(isDecidable)),
      ...this.index.names.flatMap((name) => (this.eventCasesOf(name, proofOn) ?? []).filter((entry) => entry.expected)),
      ...this.index.names.flatMap((name) => (this.uiCasesOf(name, proofOn, actorKinds) ?? []).filter((entry) => entry.expected)),
    ];
    return { covered: counted.filter((entry) => entry.covered).length, total: counted.length };
  }
}

function emptyChecklist(shape: ActionShape, access: HttpAccess | undefined, judgedByARun: boolean): CaseEntry[] {
  return expectedCasesFor(access).map((kind) => ({
    kind,
    expected: true,
    covered: false,
    written: false,
    ...(judgedByARun ? { proof: 'notPlayed' as const } : {}),
    applies: caseApplies(kind, shape, access),
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: 0,
  }));
}

/** Cases outside the checklist (conflict, too many requests, server error) appear only when observed. */
function buildCases(
  models: readonly ScenarioModel[],
  subjects: CaseSubjects,
  scopes: ReadonlyMap<string, ScenarioScope>,
  proofOf: ProofOf,
): Map<string, CaseEntry[]> {
  const result = new Map<string, CaseEntry[]>();
  for (const [subject, byKind] of caseBucketsOf(models, subjects, scopes, proofOf)) {
    const { shape, access } = subjects.subject(subject);
    const template = expectedCasesFor(access);
    const expected = template.map((kind) => caseOf(kind, true, byKind.get(kind), shape, access));
    const observed = OUTCOME_KINDS.filter((kind) => !template.includes(kind))
      .filter((kind) => byKind.has(kind))
      .map((kind) => caseOf(kind, false, byKind.get(kind), shape, access));
    result.set(subject, [...expected, ...observed]);
  }
  return result;
}

function caseBucketsOf(
  models: readonly ScenarioModel[],
  subjects: CaseSubjects,
  scopes: ReadonlyMap<string, ScenarioScope>,
  proofOf: ProofOf,
): Map<string, Map<OutcomeKind, CaseBucket>> {
  const perSubject = new Map<string, Map<OutcomeKind, CaseBucket>>();
  for (const model of models) {
    if (model.actors.length === 0 || model.actions.length === 0) continue;
    const reading = scopes.get(model.key)?.reading;
    for (const action of model.actions) {
      const performers = performerContextsOf(model, action);
      for (const { subject, proofKey, way } of subjects.played(model, action)) {
        const byKind = perSubject.get(subject) ?? new Map<OutcomeKind, CaseBucket>();
        perSubject.set(subject, byKind);

        // Two codes of the same kind in one scenario are one tested case, not two.
        const access = subjects.subject(subject).access;
        for (const kind of scenarioCases(model.outcomes, reading, access)) {
          const bucket = byKind.get(kind) ?? { outcomes: new Set(), facts: new Set(), authentications: new Set(), proofs: [], scenarios: 0, waysNotPlayed: new Set(), scenarioNotPlayed: false };
          const proof = proofOf(proofKey);
          if (proof !== undefined) bucket.proofs.push(proof);
          if (proof === 'notPlayed') {
            const notReplayed = wayNotReplayed(way, proofOf(model.key));
            if (notReplayed !== undefined) bucket.waysNotPlayed.add(notReplayed);
            else bucket.scenarioNotPlayed = true;
          }
          for (const code of model.outcomes) if (caseKindUnderScope(code, reading, access) === kind) bucket.outcomes.add(code);
          for (const performer of performers) {
            for (const fact of performer.facts) bucket.facts.add(fact);
            for (const authentication of performer.authentications) bucket.authentications.add(authentication);
          }
          bucket.scenarios += 1;
          byKind.set(kind, bucket);
        }
      }
    }
  }
  return perSubject;
}

// Only the actors who play the use case: one the Background signs out beside them does not make its 401.
function performerContextsOf(model: ScenarioModel, action: string): ActorContext[] {
  return performancesOf(model)
    .filter((performance) => performance.action === action)
    .map((performance) => actorContextOf(model, performance.actor));
}

function caseOf(kind: OutcomeKind, expected: boolean, bucket: CaseBucket | undefined, shape: ActionShape, access: HttpAccess | undefined): CaseEntry {
  const written = bucket !== undefined;
  const proof = strongestProof(bucket?.proofs ?? []);
  return {
    kind,
    expected,
    covered: isCovered(written, proof),
    written,
    ...(proof === undefined ? {} : { proof }),
    ...(proof === 'notPlayed' && bucket !== undefined && bucket.waysNotPlayed.size > 0 && !bucket.scenarioNotPlayed ? { notPlayedThrough: [...bucket.waysNotPlayed].sort() } : {}),
    applies: caseApplies(kind, shape, access, written),
    outcomes: bucket ? [...bucket.outcomes].sort() : [],
    facts: bucket ? [...bucket.facts].sort() : [],
    authentications: bucket ? [...bucket.authentications].sort() : [],
    scenarios: bucket?.scenarios ?? 0,
  };
}
