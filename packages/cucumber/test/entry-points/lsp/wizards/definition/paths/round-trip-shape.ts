import { shapeOf } from './definition-shape';

/**
 * What a definition is made of, as an author chooses it: what the assistant has to choose the same. Neither the words
 * of its phrase, which the step gives, nor the names of its values, which the assistant names neutrally, nor the
 * bodies its callbacks leave to the author.
 */
export interface WritingSignature {
  readonly builder: string;
  /** The type of each slot of the phrase, in order: `customer`, `actor`, `string`, `sku`. */
  readonly slots: readonly string[];
  /** Each call chained on the builder and what it applies to: `applyIn ordersDb`, `not.createdIn ordersDb.tables.orders`. */
  readonly chain: readonly string[];
  /** The use case a When performs, and the way it names with `.by(…)`. */
  readonly performs?: string;
  readonly performedBy?: string;
  /** The event a When delivers. */
  readonly delivers?: string;
}

export function signatureOf(code: string): WritingSignature | undefined {
  const shape = shapeOf(code);
  if (shape === undefined) return undefined;
  const performed = /\.performs\(\s*([A-Za-z_$][\w$]*)(?:\.by\(\s*(['"`])([^'"`]*)\2)?/.exec(code);
  const delivered = /\.deliver\(\s*([A-Za-z_$][\w$.]*)/.exec(code);
  return {
    builder: shape.builder,
    slots: [...(shape.pattern ?? '').matchAll(/\{([^}]*)\}/g)].map((slot) => {
      const [name = '', type = name] = (slot[1] ?? '').split(':');
      return type;
    }),
    chain: shape.chain.map((call) => `${call.negated ? 'not.' : ''}${call.method} ${call.values[0] ?? ''}`.trim()),
    ...(performed?.[1] === undefined ? {} : { performs: performed[1] }),
    ...(performed?.[3] === undefined ? {} : { performedBy: performed[3] }),
    ...(delivered?.[1] === undefined ? {} : { delivers: delivered[1] }),
  };
}

/** What the assistant opens to any actor, whoever the step names: any actor may try a use case or a gesture, and what it got back follows it. Its author may narrow it. */
const OPEN_TO_ANY_ACTOR: ReadonlySet<string> = new Set(['When.ActorPerforms', 'When.ActorInteractsWithUI', 'Then.Result', 'Then.UI.AccessDenied']);

/**
 * What the definition written chose otherwise than the one expected, a line each; nothing when it chose the same. The
 * assistant keeps the type of actor the step names, which its author may widen to any actor once another plays it.
 */
export function signatureDifferences(written: WritingSignature, expected: WritingSignature, actorTypes: readonly string[]): string[] {
  const differing: string[] = [];
  const compare = (what: string, got: string | undefined, wanted: string | undefined) => {
    if ((got ?? '') !== (wanted ?? '')) differing.push(`${what}: ${got ?? '(none)'} ≠ expected ${wanted ?? '(none)'}`);
  };
  compare('builder', written.builder, expected.builder);
  const widenedLikeExpected = written.slots.map((slot, index) => (expected.slots[index] === 'actor' && actorTypes.includes(slot) ? 'actor' : slot));
  const expectedSlots = expected.slots.map((slot, index) => (OPEN_TO_ANY_ACTOR.has(written.builder) && written.slots[index] === 'actor' && actorTypes.includes(slot) ? 'actor' : slot));
  compare('slots', widenedLikeExpected.join(', '), expectedSlots.join(', '));
  compare('chain', [...written.chain].sort().join(' · '), [...expected.chain].sort().join(' · '));
  compare('use case performed', written.performs, expected.performs);
  compare('way performed', written.performedBy, expected.performedBy);
  compare('event delivered', written.delivers, expected.delivers);
  return differing;
}

/** Farther than any definition: what is being written is a page, an actor, a system, which a definition of the project already has. */
const NOT_A_DEFINITION = 100;

/**
 * How far a definition half written stands from the one expected: each part it has and the expected has not counts more
 * than one it still misses. None while nothing is written.
 */
export function signatureDistance(code: string | undefined, expected: WritingSignature, actorTypes: readonly string[]): number | undefined {
  if (code === undefined || code.trim() === '') return undefined;
  const written = signatureOf(code);
  if (written === undefined) return NOT_A_DEFINITION;
  const wanted = [...expected.chain];
  const beyond = written.chain.filter((call) => {
    const at = wanted.indexOf(call);
    if (at !== -1) wanted.splice(at, 1);
    return at === -1;
  });
  const others = signatureDifferences({ ...written, chain: [] }, { ...expected, chain: [] }, actorTypes);
  return 2 * beyond.length + wanted.length + others.length;
}
