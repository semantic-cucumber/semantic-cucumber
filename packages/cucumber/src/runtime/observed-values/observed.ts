import { inspect } from 'node:util';
import { withoutSecrets } from '@semantic-cucumber/system/internal';
import { isPartialRecord, matchesDeep } from '../fact-checks/deep-subset';
import { describeProvenance, rootProvenance, selectedAmong, stepInto, weakened, weakestOf, type AttemptReading, type ProofNature, type Provenance } from './provenance';
import { dataOf, readOnlyView } from './read-only-view';
import { resultNatureOf, type ResultNature } from './result-natures';
import { unreadableChoices } from '../front/elements/choice/choice-option';

export interface Subject {
  readonly data: object;
  readonly view: object;
  readonly provenance: Provenance;
}

/** What `should` gives on a subject: the verb that observed knows which checks apply to what it read. */
export type Vocabulary = (subject: Subject) => unknown;

type ArrayMethod = (this: unknown, ...handed: unknown[]) => unknown[];

// `undefined` would fail further on, saying nothing of why the choice could not be read.
function refuseUnreadChoices(data: object, key: string | symbol): void {
  const unreadable = unreadableChoices(data);
  if ((key === 'chosen' || key === 'options') && !(key in data) && unreadable !== undefined) throw new Error(unreadable);
}

export function isShownByAView(data: unknown): data is object {
  return Array.isArray(data) || isPartialRecord(data);
}

export function observed<Read>(read: Read, reading: AttemptReading, vocabulary: Vocabulary): Read {
  return new ObservedViews(vocabulary).part(read, rootProvenance(reading)) as Read;
}

class ObservedViews {
  private readonly views = new WeakMap<object, object>();
  private readonly provenances = new WeakMap<object, Provenance>();

  constructor(private readonly vocabulary: Vocabulary) {}

  // One view of one part, at the place it was first read: `orders[0] === orders[0]`, and a selection reads its
  // elements where they stand in what was observed.
  private viewOf<T extends object>(data: T, firstReadAt: Provenance): T {
    const known = this.views.get(data);
    if (known !== undefined) return known as T;
    const view: T = readOnlyView(data, {
      read: (key) => (Array.isArray(data) ? this.readOfCollection(data, key, firstReadAt, view as readonly unknown[]) : this.readOfObject(data, key, firstReadAt, view)),
      name: () => describeProvenance(firstReadAt),
    });
    this.views.set(data, view);
    this.provenances.set(view, firstReadAt);
    return view;
  }

  private readOfObject(data: object, key: string | symbol, provenance: Provenance, view: object): unknown {
    if (key === 'should') return this.vocabulary({ data, view, provenance });
    refuseUnreadChoices(data, key);
    return this.part(Reflect.get(data, key), stepInto(provenance, `.${String(key)}`));
  }

  private readOfCollection(data: readonly unknown[], key: string | symbol, provenance: Provenance, view: readonly unknown[]): unknown {
    if (key === 'should') return this.vocabulary({ data, view, provenance });
    if (key === 'where') return (expected: unknown) => this.selectedBy(data, expected, provenance, view);
    const member: unknown = Reflect.get(data, key);
    if (typeof member !== 'function') return this.part(member, stepInto(provenance, `[${String(key)}]`));
    const proves = resultNatureOf(key);
    // A method is left unbound: called on the view, it reads each element through it, and hands observed elements
    // to the function of the author.
    if (proves === undefined) return member;
    return (...handed: unknown[]) => this.resultOf(view, member as ArrayMethod, handed, weakened(stepInto(provenance, `.${String(key)}(…)`), this.proven(proves, handed)));
  }

  // An instance of a class, a date, a map or a buffer reads itself through private fields and slots a view does not
  // have: it is given as it is, read whole or held by a row.
  part(member: unknown, at: Provenance): unknown {
    const data = dataOf(member);
    return isShownByAView(data) ? this.viewOf(data, at) : data;
  }

  private selectedBy(among: readonly unknown[], expected: unknown, provenance: Provenance, view: readonly unknown[]): unknown {
    const matching = (element: unknown): boolean => matchesDeep(dataOf(element), expected);
    const step = `.where(${inspect(withoutSecrets(expected), { depth: null, breakLength: Infinity })})`;
    return this.resultOf(view, Array.prototype.filter as ArrayMethod, [matching], selectedAmong(provenance, step, among, expected));
  }

  private resultOf(view: readonly unknown[], method: ArrayMethod, handed: readonly unknown[], provenance: Provenance): unknown {
    return this.viewOf(
      method.apply(view, [...handed]).map((element) => dataOf(element)),
      provenance,
    );
  }

  private proven(result: ResultNature, handed: readonly unknown[]): ProofNature {
    return result === 'joined' ? weakestOf(...handed.map((joined) => this.natureOf(joined))) : result;
  }

  private natureOf(joined: unknown): ProofNature {
    const provenance = typeof joined === 'object' && joined !== null ? this.provenances.get(joined) : undefined;
    if (provenance !== undefined) return provenance.nature;
    return Array.isArray(joined) ? weakestOf(...joined.map((element: unknown) => this.natureOf(element))) : 'mixed';
  }
}
