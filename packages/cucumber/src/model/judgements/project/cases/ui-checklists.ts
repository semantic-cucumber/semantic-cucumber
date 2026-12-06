import type { ActorKind } from '../../../../analysis/declarations/actor-kinds';
import { UNREAD_ACCESS, type HttpAccess } from '../../../../vocabulary/outcome-kind';
import { posedFailureNeverMet } from '../../../dependencies/dependency-outage';
import type { ScenarioModel } from '../../../scenario-model';
import type { RunsOf } from '../run/run-reading';
import { owesAnOutage } from '../use-cases/dependencies';
import { isCovered, strongestProof, type CaseProof, caseProofOf, proofUnderPosedFailure } from './case-proof';

/**
 * A use case of the screen has no status code: its case comes from the refusal its scenario expects, the API it puts
 * down, the business refusal it declares, or else its nominal play. No case proper to a front for now: the back's,
 * read on the screen.
 */
export type UiCaseKind = 'nominal' | 'unauthenticated' | 'forbidden' | 'credentialsRefused' | 'businessRefusal' | 'outage';

export interface UiCaseEntry {
  readonly kind: UiCaseKind;
  readonly expected: boolean;
  readonly covered: boolean;
  readonly written: boolean;
  readonly proof?: CaseProof;
  readonly scenarios: number;
}

export interface UiCaseReading {
  readonly useCase: string;
  readonly access: HttpAccess | undefined;
  readonly proofOf: (key: string) => CaseProof | undefined;
  readonly runsOf: RunsOf;
  readonly actorKinds: Readonly<Record<string, ActorKind>>;
}

const REFUSALS_BY_ACCESS: Readonly<Record<HttpAccess, readonly UiCaseKind[]>> = {
  authenticated: ['unauthenticated'],
  restricted: ['unauthenticated', 'forbidden'],
  public: [],
  login: ['credentialsRefused'],
};

export function uiCases(played: readonly ScenarioModel[], reading: UiCaseReading): UiCaseEntry[] {
  const access = reading.access ?? UNREAD_ACCESS;
  const tally = new Map<UiCaseKind, number>();
  const proofs = new Map<UiCaseKind, CaseProof[]>();
  for (const model of played) {
    const kind = classifyUiScenario(model, access, reading);
    tally.set(kind, (tally.get(kind) ?? 0) + 1);
    const proof = caseProofOf(proofUnderPosedFailure(reading.proofOf(model.key), outageNeverMet(model, kind)));
    if (proof !== undefined) proofs.set(kind, [...(proofs.get(kind) ?? []), proof]);
  }
  const owesOutage = played.some((model) =>
    owesAnOutage(model, reading.runsOf([{ feature: model.feature, scenario: model.scenario, key: model.key }]), { triggered: (model.triggered ?? []).includes(reading.useCase) }),
  );
  const template: readonly UiCaseKind[] = ['nominal', ...REFUSALS_BY_ACCESS[access], ...(owesOutage ? ['outage' as const] : [])];
  const entry = (kind: UiCaseKind, expected: boolean): UiCaseEntry => {
    const written = (tally.get(kind) ?? 0) > 0;
    const proof = strongestProof(proofs.get(kind) ?? []);
    return { kind, expected, covered: isCovered(written, proof), written, ...(proof === undefined ? {} : { proof }), scenarios: tally.get(kind) ?? 0 };
  };
  const observed = [...tally.keys()].filter((kind) => !template.includes(kind));
  return [...template.map((kind) => entry(kind, true)), ...observed.map((kind) => entry(kind, false))];
}

/** A failure posed and never met plays no outage, whatever the scenario did besides. */
export function outageNeverMet(model: ScenarioModel, kind: UiCaseKind): boolean {
  return kind === 'outage' && posedFailureNeverMet(model);
}

type UiScenarioReading = Pick<UiCaseReading, 'runsOf' | 'actorKinds'>;

export function classifyUiScenario(model: ScenarioModel, access: HttpAccess, reading: UiScenarioReading): UiCaseKind {
  const steps = model.gherkin ?? [];
  if (steps.some((step) => step.expectsRefusal === true)) return refusalOf(model, access, reading);
  if (model.dependencies.some((dependency) => dependency.failing)) return 'outage';
  // Declared, never read from an API answering a 4xx: such an answer is also that of a play that succeeds.
  return steps.some((step) => step.businessRefusal === true) ? 'businessRefusal' : 'nominal';
}

/** The run knows who presented a valid identity; without one, an anonymous actor is the only certainty. */
function refusalOf(model: ScenarioModel, access: HttpAccess, reading: UiScenarioReading): UiCaseKind {
  if (access === 'login') return 'credentialsRefused';
  const measured = reading.runsOf([{ feature: model.feature, scenario: model.scenario, key: model.key }]).find((run) => run.refusal !== undefined)?.refusal?.kind;
  if (measured !== undefined) return measured;
  return model.actors.some((actor) => reading.actorKinds[actor] === 'anonymous') ? 'unauthenticated' : 'forbidden';
}
