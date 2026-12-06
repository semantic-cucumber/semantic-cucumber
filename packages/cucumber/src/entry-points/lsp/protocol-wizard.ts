import type { ComposedScenario, Intention, Location } from './protocol';

/** The assistants of the contract: where one starts, the state it is drawn from, the moves it takes, what finishing does. */

export type WizardKind = 'definition' | 'useCase' | 'presentation' | 'content' | 'value';

/**
 * Where an assistant starts: a step of a feature (create or migrate its definition), the `performs(` argument (create
 * the use case), the `{}` left to write in a definition (write it), a name to present (declare an actor). A step the
 * composer holds is not in a file yet: it comes with the scenario composed, which finishing writes into its feature.
 */
export type WizardStart = (
  | { readonly kind: WizardKind; readonly at: Location }
  | { readonly kind: 'definition' | 'presentation'; readonly composed: ComposedStepRef }
) & {
  /** Questions already answered, by their id: what the composer knows before the assistant asks it. */
  readonly answers?: readonly (readonly [string, string])[];
};

/** A step of the scenario composed, as the composer's requests carry the scenario. */
export interface ComposedStepRef extends ComposedScenario {
  /** Its 0-based line in the composed text. */
  readonly step: number;
}

export type WizardMove =
  | { readonly kind: 'answer'; readonly step: string; readonly value: string }
  | { readonly kind: 'back' }
  | { readonly kind: 'goto'; readonly index: number };

/** An assistant at a point of its walk: what was answered, the question to answer now, the code as it stands. */
export interface WizardState {
  readonly session: string;
  readonly title: string;
  /** What it is about: `Given the clock is frozen`, `actor.performs(closeAccount`. */
  readonly subject: string;
  /** A sentence per answer given, each going back to its question (`goto` its index); the part being walked as a heading. */
  readonly recap: { readonly lines: readonly { readonly text: string; readonly index: number; readonly depth?: 1 }[]; readonly heading?: string };
  /** How many answers were given, a recap line or not: the client goes back while there is one. */
  readonly answered: number;
  /** Absent once everything is answered. */
  readonly step?: WizardStep;
  /** The code as it stands, once enough is known. */
  readonly preview?: { readonly title: string; readonly file: string; readonly code: string };
  /** Everything answered: what finishing will do, a sentence each. */
  readonly summary?: readonly string[];
  /** What the author should know before writing: a value of the step the code never receives. Absent when none. */
  readonly warnings?: readonly string[];
  /** Everything answered: each file finishing writes, before anything is written. */
  readonly files?: readonly WizardFile[];
  readonly finished: boolean;
  /** The words around the questions: the buttons, the filter, what an empty list says. */
  readonly labels: WizardLabels;
}

/** A file finishing writes: what it brings to the scenario, its text now (none for a file it creates) and once written. */
export interface WizardFile {
  /** Relative to the root the project is shown from. */
  readonly path: string;
  readonly uri: string;
  readonly created: boolean;
  readonly why: string;
  readonly before?: string;
  readonly after: string;
}

export interface WizardLabels {
  readonly back: string;
  readonly cancel: string;
  readonly next: string;
  readonly finish: string;
  readonly ready: string;
  readonly filter: string;
  readonly nothingMatches: string;
  readonly nothingDeclared: string;
  readonly changeAnswer: string;
  readonly writeLater: string;
  readonly files: string;
  readonly created: string;
  readonly modified: string;
  /** The title of a file of the list: what clicking it shows. */
  readonly showFile: string;
  /** What cancelling asks once answers were given, and its two ways out. */
  readonly discardAnswers: string;
  readonly discard: string;
  readonly keepGoing: string;
  /** Said of the option the step suggests, which the panel marks by a bulb only. */
  readonly suggested: string;
}

export type WizardStep = ChoiceStep | ChecksStep | TextStep | BlockedStep;

interface StepBase {
  readonly id: string;
  /** Short, for the recap: `System`. */
  readonly label: string;
  readonly question: string;
  readonly hint?: string;
}

export interface ChoiceStep extends StepBase {
  readonly kind: 'choice';
  readonly sections: readonly { readonly label?: string; readonly options: readonly WizardOption[] }[];
  /** The ways out of the list — a new file, a new use case — always in sight, never filtered away. */
  readonly pinned: readonly WizardOption[];
  /** Chips that keep only the options tagged with them. */
  readonly filters: readonly string[];
  /** No answer to start on: the suggestions are as likely as one another, a wrong one preselected being followed. */
  readonly startsUnchosen?: true;
}

export interface WizardOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly detail?: string;
  readonly intention?: Intention;
  readonly tags: readonly string[];
  readonly suggested?: true;
  /** A value the option needs once chosen, typed under it: the answer is then `<id>:<value>`, checked as typed. */
  readonly input?: { readonly value: string; readonly placeholder?: string; readonly chips?: readonly { readonly label: string; readonly title: string }[] };
}

/** Boxes to tick, ticked as proposed; the answer is the ids ticked, as a JSON array. */
export interface ChecksStep extends StepBase {
  readonly kind: 'checks';
  readonly items: readonly CheckItem[];
}

export interface CheckItem {
  readonly id: string;
  readonly label: string;
  /** What the item holds: a value, a change. */
  readonly detail?: string;
  /** Why it is not proposed. */
  readonly note?: string;
  readonly checked: boolean;
}

export interface TextStep extends StepBase {
  readonly kind: 'text';
  readonly example?: string;
  readonly value: string;
  readonly placeholder?: string;
  /** Groups of words to insert at the caret: `Roles: customer, merchandiser`. */
  readonly chips: readonly { readonly label: string; readonly chips: readonly { readonly label: string; readonly title: string }[] }[];
  /** Code rather than a line: an answer of an API, a row. */
  readonly multiline: boolean;
  /** The label of the button that answers « write it later »: the code keeps an empty place, listed as left to write. */
  readonly later?: string;
  /** Checked once answered, never as typed: a whole step rewritten reads wrong at each keystroke until it is done. */
  readonly checkedOnAnswer?: boolean;
}

/** A walk that cannot go on: why, and what to do first. */
export interface BlockedStep extends StepBase {
  readonly kind: 'blocked';
}

export interface WizardResult {
  /** An LSP `WorkspaceEdit`, file creations included, the client applies. */
  readonly edit: unknown;
  readonly reveal?: Location;
  /** The assistant that follows: the use case after a definition that performs one not declared yet. */
  readonly next?: WizardStart;
  /** Started from the composer: where the scenario stands in its feature now that the edit writes it there. */
  readonly scenario?: Location;
}
