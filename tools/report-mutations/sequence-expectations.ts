import type { SequenceMessage, SequenceView } from '../../packages/cucumber/src/model/sequence/sequence-view';
import { runOf, type ScenarioInReport, type Verdict } from './expectations';

/**
 * An arrow of a sequence diagram, as the page draws it. A participant is named by its label or its name, in
 * any case (`orders`, `Catalog`); a field left out matches anything. `effect` is how the run read the effect the arrow
 * carries, when it carries one: observed by a phrase, consumed as an input, or silent.
 */
export interface ArrowShown {
  readonly from?: string;
  readonly to?: string;
  readonly label?: string;
  readonly effect?: 'observed' | 'consumed' | 'silent';
}

/** A participant of the diagram and its nature: actor, the service, a database, an API, a mailbox, a bus. */
export interface ParticipantShown {
  readonly name: string;
  readonly kind: 'actor' | 'sut' | 'db' | 'api' | 'mail' | 'bus' | 'dep';
}

/** The diagram the page draws for the scenario; a run that was not traced has none. */
function viewOf(subject: ScenarioInReport): SequenceView | Verdict {
  const { run } = runOf(subject);
  const view = (run as { readonly sequenceView?: SequenceView }).sequenceView;
  if (view === undefined) return `"${subject.scenario}" has no sequence diagram: read it on a traced run (suite.scenario(…).traced()).`;
  return view;
}

function names(view: SequenceView, index: number): string[] {
  const participant = view.participants[index];
  return participant === undefined ? [] : [participant.label, participant.name].map((name) => name.toLowerCase());
}

function effectOf(message: SequenceMessage): string | undefined {
  return message.effect ?? (message.detail.kind === 'effects' ? message.detail.effects[0]?.channel : undefined);
}

function matches(view: SequenceView, message: SequenceMessage, expected: ArrowShown): boolean {
  return (
    (expected.from === undefined || names(view, message.from).includes(expected.from.toLowerCase())) &&
    (expected.to === undefined || names(view, message.to).includes(expected.to.toLowerCase())) &&
    (expected.label === undefined || message.label === expected.label) &&
    (expected.effect === undefined || effectOf(message) === expected.effect)
  );
}

function drawn(view: SequenceView): string {
  const arrows = view.messages.map((message) => {
    const effect = effectOf(message);
    return `${view.participants[message.from]?.label} → ${view.participants[message.to]?.label}: ${message.label}${effect === undefined ? '' : ` (${effect})`}`;
  });
  return arrows.length === 0 ? 'no arrow' : arrows.join('; ');
}

function describe(arrow: ArrowShown): string {
  return `${arrow.from ?? '*'} → ${arrow.to ?? '*'}: ${arrow.label ?? '*'}${arrow.effect === undefined ? '' : ` (${arrow.effect})`}`;
}

/** These arrows, in this order, others may come between; with `only`, these arrows and no other. */
export function arrowsShown(subject: ScenarioInReport, expected: readonly ArrowShown[], only = false): Verdict {
  const view = viewOf(subject);
  if (typeof view === 'string' || view === undefined) return view;
  if (only) {
    const exact = view.messages.length === expected.length && view.messages.every((message, index) => matches(view, message, expected[index]!));
    return exact ? undefined : `The diagram of "${subject.scenario}" is not exactly ${expected.map(describe).join('; ')}; it draws ${drawn(view)}.`;
  }
  let next = 0;
  for (const arrow of expected) {
    const found = view.messages.findIndex((message, index) => index >= next && matches(view, message, arrow));
    if (found === -1) return `The diagram of "${subject.scenario}" draws no ${describe(arrow)} after the arrows before it; it draws ${drawn(view)}.`;
    next = found + 1;
  }
  return undefined;
}

/** None of these arrows, anywhere in the diagram. */
export function noArrowShown(subject: ScenarioInReport, unexpected: readonly ArrowShown[]): Verdict {
  const view = viewOf(subject);
  if (typeof view === 'string' || view === undefined) return view;
  const shown = unexpected.filter((arrow) => view.messages.some((message) => matches(view, message, arrow)));
  return shown.length === 0 ? undefined : `The diagram of "${subject.scenario}" draws ${shown.map(describe).join('; ')}.`;
}

/** These participants, each of its nature; others may be there. */
export function participantsShown(subject: ScenarioInReport, expected: readonly ParticipantShown[]): Verdict {
  const view = viewOf(subject);
  if (typeof view === 'string' || view === undefined) return view;
  const missing = expected.filter(
    (participant) =>
      !view.participants.some(
        (drawnParticipant) =>
          drawnParticipant.kind === participant.kind &&
          [drawnParticipant.label, drawnParticipant.name].some((name) => name.toLowerCase() === participant.name.toLowerCase()),
      ),
  );
  if (missing.length === 0) return undefined;
  const present = view.participants.map((participant) => `${participant.label} (${participant.kind})`).join(', ');
  return `The diagram of "${subject.scenario}" has no ${missing.map((participant) => `${participant.name} (${participant.kind})`).join(', ')}; it shows ${present}.`;
}
