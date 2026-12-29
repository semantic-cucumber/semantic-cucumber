import { mergeHeldSystems, type HeldSystems } from '../../model/facts/run/held-systems';

export type HeldSystemsReader = () => HeldSystems | undefined;

// A CommonJS suite loads a library and a system of its own, apart from those of the formatter, which is an ES module:
// only the copy that built the views can recognise them, so it offers its reader on globalThis.
const READERS = Symbol.for('@semantic-cucumber/held-systems-readers');

function offeredReaders(): Set<HeldSystemsReader> {
  const host = globalThis as Record<symbol, unknown>;
  return (host[READERS] ??= new Set<HeldSystemsReader>()) as Set<HeldSystemsReader>;
}

export function offerHeldSystemsReader(read: HeldSystemsReader): void {
  offeredReaders().add(read);
}

export function offeredHeldSystems(): HeldSystems | undefined {
  return mergeHeldSystems([...offeredReaders()].map((read) => read()));
}
