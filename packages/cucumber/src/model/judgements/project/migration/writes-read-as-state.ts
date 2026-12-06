import type { EffectChange } from '../../../facts/run/execution';
import { unverifiedEffectsOf } from './unverified-effects';
import { owns } from '../../../../vocabulary/system-ownership';

/** The verbs of a fact that check a change of what is stored: the one a `.holdsIn` gives way to. */
export type ChangeVerb = 'changedIn' | 'createdIn' | 'updatedIn' | 'removedFrom';

interface ReadingStep {
  readonly text: string;
  readonly role: string | undefined;
  readonly line?: number;
  readonly systems?: readonly { readonly key: string; readonly mentioned?: boolean; readonly reads?: string }[];
}

interface JudgedRun {
  readonly status?: string;
  readonly silentEffects?: readonly { readonly system: string; readonly systemKey?: string; readonly change?: EffectChange }[];
}

export interface WriteReadAsState {
  readonly line?: number;
  readonly step: string;
  /** The table, the key or the store the When wrote, as the run names it. */
  readonly written: string;
  readonly verb: ChangeVerb;
  /** The Then read the system whole: it may have looked at another of its tables. */
  readonly guessed?: true;
}

/**
 * The writes of the When no step checks that a Then read as they stand (`.holdsIn`): the scenario looks at the right
 * place with a verb that proves no write, a Given being able to pose the same value. Each is named once, on the first
 * Then that read it, with the verb that checks it as a change. A Then that read the very place comes first. One that
 * read the system whole is named as a guess, since it may have looked at another table: the write is unverified either way.
 */
export function writesReadAsStateOf(steps: readonly ReadingStep[], run: JudgedRun | undefined): readonly WriteReadAsState[] {
  // A Then before the last When read what an earlier act left: it is right to read a state.
  const afterTheLastWhen = steps.slice(steps.map((step) => step.role).lastIndexOf('action') + 1);
  return unverifiedEffectsOf(run).flatMap((effect) => {
    const written = effect.systemKey ?? effect.system;
    const verb = verbChecking(effect.change);
    const outcomes = afterTheLastWhen.filter((step) => step.role === 'outcome');
    const exact = outcomes.find((step) => readsIt(step, (system) => system.reads === written));
    const whole = outcomes.find((step) => readsIt(step, (system) => system.reads === undefined && owns(system.key, written)));
    const reading = exact ?? whole;
    if (verb === undefined || reading === undefined) return [];
    return [{ ...(reading.line === undefined ? {} : { line: reading.line }), step: reading.text, written, verb, ...(exact === undefined ? { guessed: true as const } : {}) }];
  });
}

function readsIt(step: ReadingStep, read: (system: NonNullable<ReadingStep['systems']>[number]) => boolean): boolean {
  return (step.systems ?? []).some((system) => system.mentioned === true && read(system));
}

// A model an older release froze says no change: nothing is advised on it.
function verbChecking(change: EffectChange | undefined): ChangeVerb | undefined {
  switch (change?.kind) {
    case 'keptNow':
    case 'noLongerKept':
    case 'contentChanged':
      return 'changedIn';
    case 'countChange':
      return change.delta > 0 ? 'createdIn' : 'removedFrom';
    case 'state':
      return verbOfTheOnlyKind(change);
    default:
      return undefined;
  }
}

function verbOfTheOnlyKind(change: { readonly created: number; readonly updated: number; readonly removed: number }): ChangeVerb {
  const kinds = ([['createdIn', change.created], ['updatedIn', change.updated], ['removedFrom', change.removed]] as const).filter(([, count]) => count > 0);
  return kinds.length === 1 ? kinds[0]![0] : 'changedIn';
}
