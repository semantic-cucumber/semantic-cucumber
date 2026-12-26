import type { CheckItem, WizardOption, WizardStep } from '../../../../../../src/entry-points/lsp/protocol';
import type { Walk, Wizard, WizardAnswers } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';

/** How a path of the walk ended. */
export type PathEnd =
  | { readonly kind: 'finished'; readonly walk: Walk }
  | { readonly kind: 'blocked'; readonly walk: Walk }
  | { readonly kind: 'deadEnd'; readonly walk: Walk; readonly why: string }
  | { readonly kind: 'thrown'; readonly error: string }
  | { readonly kind: 'cut'; readonly why: string };

export interface WizardPath {
  readonly answers: WizardAnswers;
  readonly end: PathEnd;
}

/** A remark on a question met on the way, independent of the path that met it. */
export interface StepRemark {
  readonly answers: WizardAnswers;
  readonly step: string;
  readonly remark: string;
}

export interface Exploration {
  readonly paths: readonly WizardPath[];
  readonly remarks: readonly StepRemark[];
}

export interface Bounds {
  /** The most answers a path gives before it is cut. */
  readonly depth: number;
  /** The most paths walked from one start. */
  readonly paths: number;
  /** The most times a repeated question (`more1`, `more2`…) is answered by going on. */
  readonly repeats: number;
  /**
   * The questions whose answer changes nothing of what was asked before, like where the file goes: each of their
   * options is walked once, the first one only afterwards, so that they do not multiply the paths.
   */
  readonly orthogonal: RegExp;
}

export const DEFAULT_BOUNDS: Bounds = {
  depth: 40,
  paths: 20000,
  repeats: 1,
  orthogonal: /^(file|fileName|[a-zA-Z]+[2-9])$/,
};

/** Texts tried for a text question, the first one the assistant accepts being kept. */
export type TextSamples = (step: Extract<WizardStep, { kind: 'text' }>) => readonly string[];

/** How far a walk stands from what is looked for, 0 when nothing tells them apart; none when the walk does not tell yet. */
export type Guide = (walk: Walk) => number | undefined;

/**
 * Every path of the walk from its first question: each option of a choice, the boxes of a checks question ticked all,
 * none or one at a time, a text the assistant accepts. A path ends finished, blocked, or on a defect. The walk stops at
 * the first path `found` accepts, the last of those returned. A `guide` changes the order alone: the answers it says the
 * closest are walked first, and all of them are walked when none is accepted.
 */
export function explore(wizard: Wizard, samples: TextSamples, bounds: Bounds = DEFAULT_BOUNDS, found: (path: WizardPath) => boolean = () => false, guide?: Guide): Exploration {
  const paths: WizardPath[] = [];
  const remarks: StepRemark[] = [];
  const pending = new PendingAnswers();
  pending.push({ answers: [...(wizard.answered ?? [])], distance: 0 });
  const walkedOnce = new Set<string>();
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const { answers, distance } = next;
    if (paths.length >= bounds.paths) {
      paths.push({
        answers,
        end: { kind: 'cut', why: `more than ${bounds.paths} paths` },
      });
      break;
    }
    const walked = next.walked ?? walkedSafely(wizard, answers);
    if ('error' in walked) {
      paths.push({ answers, end: { kind: 'thrown', error: walked.error } });
      continue;
    }
    const { walk } = walked;
    const ended = endOf(walk, answers, bounds);
    if (ended !== undefined) {
      const path = { answers, end: ended };
      paths.push(path);
      if (found(path)) break;
      continue;
    }
    const step = walk.current!;
    const offered = answersOffered(wizard, step, samples, answers, bounds);
    remarks.push(...offered.remarks.map((remark) => ({ answers, step: step.id, remark })));
    if (offered.values.length === 0) {
      paths.push({
        answers,
        end: {
          kind: 'deadEnd',
          walk,
          why: `no answer can be given to « ${step.id} » (${step.kind})`,
        },
      });
      continue;
    }
    const values = onceOnly(step.id, offered.values, bounds, walkedOnce);
    for (const value of [...values].reverse()) {
      const further: WizardAnswers = [...answers, [step.id, value]];
      if (guide === undefined) {
        pending.push({ answers: further, distance });
        continue;
      }
      const ahead = walkedSafely(wizard, further);
      pending.push({ answers: further, walked: ahead, distance: 'error' in ahead ? distance : (guide(ahead.walk) ?? distance) });
    }
  }
  return { paths, remarks };
}

interface Awaiting {
  readonly answers: WizardAnswers;
  readonly distance: number;
  /** Where they lead, when a guide already had to know. */
  readonly walked?: Walked;
}

/** The answers still to walk: the closest first, the last pushed among them, which goes on with the path begun. */
class PendingAnswers {
  private readonly byDistance = new Map<number, Awaiting[]>();

  push(awaiting: Awaiting): void {
    const alike = this.byDistance.get(awaiting.distance);
    if (alike === undefined) this.byDistance.set(awaiting.distance, [awaiting]);
    else alike.push(awaiting);
  }

  pop(): Awaiting | undefined {
    const left = [...this.byDistance].filter(([, alike]) => alike.length > 0);
    if (left.length === 0) return undefined;
    return left.reduce((closest, other) => (other[0] < closest[0] ? other : closest))[1].pop();
  }
}

function onceOnly(stepId: string, values: readonly string[], bounds: Bounds, walkedOnce: Set<string>): readonly string[] {
  if (!bounds.orthogonal.test(stepId)) return values;
  const key = `${stepId}=${values.join('|')}`;
  if (walkedOnce.has(key)) return values.slice(0, 1);
  walkedOnce.add(key);
  return values;
}

type Walked = { readonly walk: Walk } | { readonly error: string };

function walkedSafely(wizard: Wizard, answers: WizardAnswers): Walked {
  try {
    return { walk: wizard.walk(answers) };
  } catch (error) {
    return {
      error: error instanceof Error ? `${error.message}\n${error.stack?.split('\n').slice(1, 4).join('\n')}` : String(error),
    };
  }
}

function endOf(walk: Walk, answers: WizardAnswers, bounds: Bounds): PathEnd | undefined {
  const step = walk.current;
  if (step === undefined) {
    return walk.result === undefined ? { kind: 'deadEnd', walk, why: 'no question left and nothing to write' } : { kind: 'finished', walk };
  }
  if (step.kind === 'blocked') return { kind: 'blocked', walk };
  if (answers.some(([id]) => id === step.id))
    return {
      kind: 'deadEnd',
      walk,
      why: `« ${step.id} » is asked again after being answered`,
    };
  if (answers.length >= bounds.depth) return { kind: 'cut', why: `deeper than ${bounds.depth} answers` };
  return undefined;
}

interface Offered {
  readonly values: readonly string[];
  readonly remarks: readonly string[];
}

function answersOffered(wizard: Wizard, step: WizardStep, samples: TextSamples, answers: WizardAnswers, bounds: Bounds): Offered {
  switch (step.kind) {
    case 'choice':
      return choiceAnswers(wizard, step, samples, answers, bounds);
    case 'checks':
      return { values: checksAnswers(step.items), remarks: [] };
    case 'text':
      return textAnswers(wizard, step, samples);
    case 'blocked':
      return { values: [], remarks: [] };
  }
}

const REPEATED = /^(.*?)(\d+)$/;

/** A question asked again for another effect, another system: how many times it was already answered by going on. */
function repeatsBefore(step: WizardStep): number {
  const repeated = REPEATED.exec(step.id);
  if (repeated === null) return 0;
  return Number(repeated[2]) - 1;
}

function choiceAnswers(wizard: Wizard, step: Extract<WizardStep, { kind: 'choice' }>, samples: TextSamples, answers: WizardAnswers, bounds: Bounds): Offered {
  const options = [...step.sections.flatMap((section) => section.options), ...step.pinned];
  const remarks: string[] = [];
  const ids = options.map((option) => option.id);
  const twice = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (twice.length > 0) remarks.push(`options offered twice: ${[...new Set(twice)].join(', ')}`);
  if (options.length === 0) remarks.push('a choice without any option');
  const beyond = repeatsBefore(step) >= bounds.repeats;
  const values = options.filter((option) => !beyond || !goesOn(option)).flatMap((option) => optionAnswers(wizard, step, option, samples, remarks));
  return { values: [...new Set(values)], remarks };
}

/** An option that asks the same question once more: another effect, another system. */
function goesOn(option: WizardOption): boolean {
  return option.id === 'more';
}

function optionAnswers(wizard: Wizard, step: WizardStep, option: WizardOption, samples: TextSamples, remarks: string[]): string[] {
  if (option.input === undefined) return [option.id];
  const typed = [
    option.input.value,
    ...samples({
      kind: 'text',
      id: step.id,
      label: step.label,
      question: step.question,
      value: option.input.value,
      chips: [],
      multiline: false,
    }),
  ].filter((value) => value.trim() !== '');
  const accepted = typed.find((value) => wizard.check(step.id, `${option.id}:${value}`).ok);
  if (accepted === undefined) {
    remarks.push(`option « ${option.id} » takes a value, and none tried is accepted (${typed.slice(0, 3).join(' | ')})`);
    return [];
  }
  return [`${option.id}:${accepted}`];
}

/** All ticked, none ticked, and each alone. */
function checksAnswers(items: readonly CheckItem[]): string[] {
  const all = JSON.stringify(items.map((item) => item.id));
  const proposed = JSON.stringify(items.filter((item) => item.checked).map((item) => item.id));
  const each = items.map((item) => JSON.stringify([item.id]));
  return [...new Set([proposed, all, '[]', ...each])];
}

function textAnswers(wizard: Wizard, step: Extract<WizardStep, { kind: 'text' }>, samples: TextSamples): Offered {
  const remarks: string[] = [];
  const candidates = [...new Set([step.value, step.example ?? '', ...samples(step)].filter((value) => value.trim() !== ''))];
  const accepted = candidates.find((value) => wizard.check(step.id, value).ok);
  const values: string[] = accepted === undefined ? [] : [accepted];
  if (accepted === undefined)
    remarks.push(
      `no text tried is accepted: ${candidates
        .slice(0, 4)
        .map((value) => JSON.stringify(value))
        .join(' | ')}`,
    );
  if (step.later !== undefined) values.push('');
  return { values, remarks };
}
