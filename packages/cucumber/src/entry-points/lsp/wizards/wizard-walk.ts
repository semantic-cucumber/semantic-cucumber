import type { WizardMove, WizardOption, WizardResult, WizardState, WizardStep } from '../protocol';

/** The questions of a part walked on its own — a system declared on the way —, recalled as one once answered. */
export interface StepGroup {
  readonly key: string;
  readonly title: string;
  readonly position: number;
  readonly count: number;
}

/** A question as the server asks it: the step the client draws, with how its answer is recalled. */
export type AskedStep = WizardStep & {
  /** The sentence an answer makes in the recap, from the answer as it reads and as given; empty, it goes untold. */
  readonly recall?: (told: string, answer: string) => string;
  /** The sentence of an empty answer. */
  readonly whenEmpty?: string;
  readonly group?: StepGroup;
};

export interface TrailEntry {
  readonly label: string;
  readonly answer: string;
  readonly recalled?: string;
  readonly group?: StepGroup;
}

/** The answers given, keyed by step id, in the order given. */
export type WizardAnswers = readonly (readonly [string, string])[];

/** Where the answers given lead: the question to answer now, or, everything answered, what finishing does. */
export interface Walk {
  readonly trail: readonly TrailEntry[];
  readonly current?: AskedStep;
  readonly preview?: WizardState['preview'];
  readonly warnings?: WizardState['warnings'];
  readonly summary?: readonly string[];
  readonly files?: WizardState['files'];
  readonly result?: WizardResult;
}

/** An assistant: the walk its answers make, and what it says of a text being typed. */
export interface Wizard {
  readonly title: string;
  readonly subject: string;
  /** Questions answered before it is opened, by what the editor already knows: they are walked as the author's own. */
  readonly answered?: WizardAnswers;
  /** @param tentative What is being typed for the question asked: shown in the preview, never kept as an answer. */
  walk(answers: WizardAnswers, tentative?: readonly [string, string]): Walk;
  check(stepId: string, value: string): { readonly ok: boolean; readonly message?: string };
}

/** What is known of the outcome while a question waits: the code as it stands. */
export type Sketch = Omit<Walk, 'trail' | 'current'>;

/** Thrown by `ask` when a question is not answered yet: the walk stops there, with what it already shows. */
export class Pending {
  constructor(
    readonly step: AskedStep,
    readonly sketch: Sketch = {},
    /** What is being typed for this question, not answered yet: a preview may show it. */
    readonly typed?: string,
  ) {}
}

/** The same questions, each showing this sketch while it waits, unless a later one shows more. */
export function sketching(ask: (step: AskedStep) => string, sketch: () => Sketch): (step: AskedStep) => string {
  return (step) => {
    try {
      return ask(step);
    } catch (pending) {
      throw pending instanceof Pending ? new Pending(pending.step, { ...sketch(), ...pending.sketch }, pending.typed) : pending;
    }
  };
}

/** The answer to a step, or `Pending`; each answer recorded in the trail as its option reads. */
function asker(answers: WizardAnswers, trail: TrailEntry[], tentative?: readonly [string, string]): (step: AskedStep) => string {
  const given = new Map(answers);
  return (step) => {
    const answer = given.get(step.id);
    if (answer === undefined || step.kind === 'blocked') throw new Pending(step, {}, tentative?.[0] === step.id ? tentative[1] : undefined);
    const recalled = recallOf(step, answer);
    trail.push({ label: step.label, answer: toldOf(step, answer), ...(recalled === undefined ? {} : { recalled }), ...(step.group === undefined ? {} : { group: step.group }) });
    return answer;
  };
}

/** Walks the answers, the questions left unanswered stopping it where they are asked. */
export function walkUntilPending(answers: WizardAnswers, walk: (ask: (step: AskedStep) => string) => Omit<Walk, 'trail'>, tentative?: readonly [string, string]): Walk {
  const trail: TrailEntry[] = [];
  try {
    return { trail, ...walk(asker(answers, trail, tentative)) };
  } catch (pending) {
    if (!(pending instanceof Pending)) throw pending;
    return { trail, current: pending.step, ...pending.sketch };
  }
}

/** A sentence per answer, what a part declares on the way one level in; the part being walked is the heading. */
export function walkRecap(trail: readonly TrailEntry[], current: AskedStep | undefined): WizardState['recap'] {
  const lines = trail.flatMap((entry, index) =>
    entry.recalled === '' ? [] : [{ text: entry.recalled ?? `${entry.label}: ${entry.answer}`, index, ...(entry.group === undefined ? {} : { depth: 1 as const }) }],
  );
  const part = current?.group;
  return { lines, ...(part === undefined ? {} : { heading: `${part.title} — ${current!.label} (${part.position}/${part.count})` }) };
}

export function moveThrough(answers: WizardAnswers, move: WizardMove): WizardAnswers {
  switch (move.kind) {
    case 'answer': {
      // Answering a question again drops what followed it: the later questions may no longer be the same.
      const given = answers.findIndex(([id]) => id === move.step);
      return [...(given === -1 ? answers : answers.slice(0, given)), [move.step, move.value]];
    }
    case 'back':
      return answers.slice(0, -1);
    case 'goto':
      return answers.slice(0, move.index);
  }
}

/** The step as the client draws it: how the server recalls its answer stays with the server. */
export function drawnStep(step: AskedStep): WizardStep {
  const { recall: _recall, whenEmpty: _whenEmpty, group: _group, ...drawn } = step;
  return drawn;
}

function recallOf(step: AskedStep, answer: string): string | undefined {
  if (step.recall === undefined) return undefined;
  if (answer.trim() === '' && step.whenEmpty !== undefined) return step.whenEmpty;
  return step.recall(toldOf(step, answer), answer);
}

/** An answer as it reads: the label of the option chosen, those of the boxes ticked, or the text typed. */
function toldOf(step: AskedStep, answer: string): string {
  if (step.kind === 'checks') {
    const ticked = tickedIds(answer);
    return step.items.filter((item) => ticked.includes(item.id)).map((item) => item.label).join(', ');
  }
  return chosen(step, answer)?.label ?? answer;
}

/** An answer of an option that takes a value (`<id>:<value>`): the option chosen, and what was typed under it. */
export function optionWithValue(answer: string): { readonly id: string; readonly value: string } {
  const colon = answer.indexOf(':');
  return colon === -1 ? { id: answer, value: '' } : { id: answer.slice(0, colon), value: answer.slice(colon + 1).trim() };
}

/** The ids a checks step was answered with; nothing ticked when the answer does not read as a list. */
export function tickedIds(answer: string): string[] {
  try {
    const parsed: unknown = JSON.parse(answer);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function chosen(step: AskedStep, answer: string): WizardOption | undefined {
  if (step.kind !== 'choice') return undefined;
  return [...step.sections.flatMap((section) => section.options), ...step.pinned].find((option) => option.id === answer);
}
