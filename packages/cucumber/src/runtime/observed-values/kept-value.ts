import { formatValue } from '../front/closest-element';
import { describeProvenance, rootProvenance, type AttemptReading, type Provenance } from './provenance';
import { check } from './verification';
import { handedOver } from './vocabulary';

export interface AbsenceCheck {
  /** No key of that name is kept. An empty list or an empty text is a value kept, which fails this check. */
  beAbsent(): void;
}

/**
 * What a browser keeps under one name, as a callback reads it: the value with its checks, to which `beAbsent` is
 * added. When nothing is kept, the callback is still handed something, so that it can verify the absence.
 */
export function keptValue(kept: unknown, reading: AttemptReading): unknown {
  if (kept === undefined) return nothingKept(rootProvenance(reading));
  return handedOver(kept, reading, (provenance) => refusingAbsence(kept, provenance));
}

function refusingAbsence(kept: unknown, provenance: Provenance): AbsenceCheck {
  return {
    beAbsent: () =>
      check(provenance, 'beAbsent', () => {
        throw new Error(`The browser keeps ${formatValue(kept)} under it.`);
      }),
  };
}

// The type of the callback promises the value expected there, a list for instance. Every check but `beAbsent` fails
// alike, and so does reading it as that value, where the engine would say "is not a function" without the key.
// It stands on a list: an assertion that counts elements then reads its length and fails, where it would count as one
// element an object it cannot read, and pass for something kept.
function nothingKept(provenance: Provenance): object {
  const should = new Proxy(Object.freeze({}), {
    get: (_checks, verb) => (isReadByTheEngine(verb) ? undefined : () => check(provenance, verb, verb === 'beAbsent' ? absent : failingOnNothing)),
  });
  return new Proxy([], {
    get(_nothing, member) {
      if (member === 'should') return should;
      if (isReadByTheEngine(member)) return undefined;
      throw new Error(
        `The browser keeps nothing under ${describeProvenance(provenance)}, and "${member}" was read on what it keeps. To verify that it keeps nothing, use should.beAbsent().`,
      );
    },
  });
}

const absent = (): void => undefined;

function failingOnNothing(): never {
  throw new Error('The browser keeps nothing under it. To verify that it keeps nothing, use beAbsent.');
}

// A callback may return what it was handed, and a returned value is awaited: the engine then reads its `then`.
function isReadByTheEngine(member: string | symbol): member is symbol | 'then' {
  return typeof member === 'symbol' || member === 'then';
}
