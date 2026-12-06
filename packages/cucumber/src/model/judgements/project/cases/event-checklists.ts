import { posedFailureNeverMet } from '../../../dependencies/dependency-outage';
import { classifyEventScenario, EVENT_CASE_KINDS, EXPECTED_EVENT_CASES, type EventCaseKind } from '../../../events/event-kind';
import type { ScenarioModel } from '../../../scenario-model';
import type { EventCaseEntry } from '../model';
import type { RunsOf } from '../run/run-reading';
import { owesAnOutage } from '../use-cases/dependencies';
import { caseProofOf, isCovered, proofUnderPosedFailure, strongestProof, type CaseProof } from './case-proof';

/** The legitimate no-op appears only when observed, like an action's cases outside the checklist. */
export function eventCases(received: readonly ScenarioModel[], proofOf: (key: string) => CaseProof | undefined, runsOf: RunsOf): EventCaseEntry[] {
  const tally = new Map<EventCaseKind, number>();
  const proofs = new Map<EventCaseKind, CaseProof[]>();
  for (const model of received) {
    const kind = classifyEventScenario(model);
    if (kind === undefined) continue;
    tally.set(kind, (tally.get(kind) ?? 0) + 1);
    // Against a run, a failure posed and never met plays no input down (d27).
    const proof = caseProofOf(proofUnderPosedFailure(proofOf(model.key), kind === 'inputDown' && posedFailureNeverMet(model)));
    if (proof !== undefined) proofs.set(kind, [...(proofs.get(kind) ?? []), proof]);
  }
  const freeze = (kind: EventCaseKind, expected: boolean): EventCaseEntry => {
    const written = (tally.get(kind) ?? 0) > 0;
    const proof = strongestProof(proofs.get(kind) ?? []);
    return {
      kind,
      expected,
      covered: isCovered(written, proof),
      written,
      ...(proof === undefined ? {} : { proof }),
      scenarios: tally.get(kind) ?? 0,
    };
  };
  const owesInputDown = received.some((model) =>
    owesAnOutage(model, runsOf([{ feature: model.feature, scenario: model.scenario, key: model.key }]), { triggered: true }),
  );
  const template = EXPECTED_EVENT_CASES.filter((kind) => kind !== 'inputDown' || owesInputDown);
  const expected = template.map((kind) => freeze(kind, true));
  const observed = EVENT_CASE_KINDS.filter((kind) => !template.includes(kind))
    .filter((kind) => tally.has(kind))
    .map((kind) => freeze(kind, false));
  return [...expected, ...observed];
}
