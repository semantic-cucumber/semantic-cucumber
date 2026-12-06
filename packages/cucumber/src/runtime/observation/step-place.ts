import type { StepPhase } from '../../model/facts/run/observed-run';


interface GherkinStepLike {
  readonly id: string;
  readonly location: { readonly line: number };
}

interface StepsHolder {
  readonly steps?: readonly GherkinStepLike[];
}

interface ChildLike {
  readonly background?: StepsHolder;
  readonly scenario?: StepsHolder;
  readonly rule?: { readonly children?: readonly ChildLike[] };
}

/** What a step hook gives of the feature: its Gherkin document, as far as a step's place needs it. */
export interface GherkinDocumentLike {
  readonly feature?: { readonly children?: readonly ChildLike[] };
}

export interface StepPlace {
  /** 1-based, in the feature file. */
  readonly line: number;
  readonly fromBackground: boolean;
}

/** Where a played step is written: its first node id is the step's own, an example row's comes after it. */
export function stepPlaceOf(document: GherkinDocumentLike | undefined, astNodeIds: readonly string[]): StepPlace | undefined {
  const id = astNodeIds[0];
  return id === undefined ? undefined : findIn(document?.feature?.children ?? [], id);
}

function findIn(children: readonly ChildLike[], id: string): StepPlace | undefined {
  for (const child of children) {
    const found =
      lineIn(child.background, id, true) ?? lineIn(child.scenario, id, false) ?? (child.rule === undefined ? undefined : findIn(child.rule.children ?? [], id));
    if (found !== undefined) return found;
  }
  return undefined;
}

function lineIn(holder: StepsHolder | undefined, id: string, fromBackground: boolean): StepPlace | undefined {
  const step = holder?.steps?.find((candidate) => candidate.id === id);
  return step === undefined ? undefined : { line: step.location.line, fromBackground };
}

const PHASES: Readonly<Record<string, StepPhase>> = { Context: 'given', Action: 'when', Outcome: 'then' };

/** The phase of a step from the keyword Cucumber resolved; a `*` step continues the one before. */
export function phaseOf(type: string | undefined, previous: StepPhase | undefined): StepPhase {
  return PHASES[type ?? ''] ?? previous ?? 'given';
}
