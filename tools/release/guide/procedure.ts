import fs from 'node:fs';
import path from 'node:path';

export type StepKind = 'auto' | 'confirm' | 'manual';
export type StepPlace = 'lib' | 'public' | 'extension' | 'publicExtension' | 'site' | 'website' | 'tutorials' | 'web';
export type Mode = 'tour' | 'rehearsal' | 'release';
/** What may come between a step and the next: a pause, the next step within the hour, the rest within the day. */
export type StepPace = 'free' | 'hour' | 'day';

export interface Ask {
  readonly key: string;
  readonly question: string;
  readonly default?: string;
}

export interface Step {
  readonly id: string;
  readonly title: string;
  readonly why: string;
  readonly kind: StepKind;
  readonly where: StepPlace;
  readonly pace: StepPace;
  /** What stays half published while the author waits: required for any pace but free. */
  readonly paceWhy?: string;
  readonly commands: readonly string[];
  readonly instructions?: readonly string[];
  readonly asks?: readonly Ask[];
  /** Pushes, publishes, deletes or deploys: what a rehearsal never does. */
  readonly irreversible?: boolean;
  /** Reads what an irreversible step before it made: a rehearsal has nothing to read. */
  readonly rehearse?: boolean;
}

export interface Phase {
  readonly title: string;
  readonly intro: string;
  readonly steps: readonly Step[];
}

export interface Procedure {
  readonly phases: readonly Phase[];
}

/** What a mode does with a step: play it, show what it would play, or stop for the author to do it. */
export type Handling = 'run' | 'simulate' | 'show' | 'ask-author';

export function procedureOf(file = path.join(import.meta.dirname, 'procedure.json')): Procedure {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Procedure;
}

export function stepsOf(procedure: Procedure): Step[] {
  return procedure.phases.flatMap((phase) => phase.steps);
}

/**
 * The tour plays nothing. A rehearsal plays what stays on this machine, in folders of its own, and shows the rest. A
 * release plays everything, the steps that cannot be undone and those done by hand only once the author says so.
 */
export function handlingOf(step: Step, mode: Mode): Handling {
  if (mode === 'tour') return 'show';
  if (mode === 'rehearsal') return step.kind === 'auto' && step.irreversible !== true && step.rehearse !== false ? 'run' : 'simulate';
  return step.kind === 'auto' ? 'run' : 'ask-author';
}

/** A text of the procedure with its `{name}` replaced; a name nobody gave is left visible, never silently empty. */
export function filled(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}

/** The names a procedure's texts use, to check each has a value before a release reaches it. */
export function namesUsed(procedure: Procedure): Set<string> {
  const texts = stepsOf(procedure).flatMap((step) => [step.title, step.why, ...step.commands, ...(step.instructions ?? [])]);
  const phaseTexts = procedure.phases.flatMap((phase) => [phase.title, phase.intro]);
  return new Set([...texts, ...phaseTexts].flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!)));
}
