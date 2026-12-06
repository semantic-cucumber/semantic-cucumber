import type { SystemSite } from '../../../../../analysis/declarations/system-sites';

/** What the suggestion of an intent rests on: a clue's words, the project's systems the step names. */
export interface ClueRule<Id extends string> {
  readonly id: Id;
  readonly clues?: RegExp;
  readonly weight: number;
  readonly needs: 'externalApi' | 'database' | 'system' | 'nothing';
}

/** Why an intent is suggested: the words of the step its clue read, and the system or part the step names. */
export interface Because {
  readonly words?: string;
  readonly names?: string;
}

export interface Suggestion<Id extends string> {
  readonly id: Id;
  readonly score: number;
  readonly because: Because;
}

const DATABASE_KINDS: ReadonlySet<string> = new Set(['SqlDatabase', 'DocumentDatabase', 'Cache']);
/** A Given establishes a state, never an event replayed: a bus a Given names is what the fact is about, not where it lives. */
const NEVER_SET_UP: ReadonlySet<string> = new Set(['MessageBus']);
/** The kind a system's name ends with says nothing of the step: `shopStorage` is named by « shop ». */
const KIND_WORDS: ReadonlySet<string> = new Set(['db', 'database', 'storage', 'channel', 'events', 'bus', 'cache', 'mailbox', 'api']);
/** A clue of one common word raises its intent but explains nothing to the author: « because the step says “is” ». */
const BARE_WORDS = /^(is|are|has|have|no|can|knows?|exists?|without|following|contains?)$/i;
// What an intent gains when the step names the system it would set up: a table named outweighs a verb as weak as « holds »,
// never what the step says of an entity, « has no owner » staying an entity in a table the step names.
const NAMED_API = 1;
const NAMED_DATABASE = 1.5;
const NAMED_OTHER_SYSTEM = 3;

/** The intents a step suggests, best first, each with why: the clues its words match, the systems it names. */
export function suggestionsOf<Id extends string>(rules: readonly ClueRule<Id>[], systems: readonly SystemSite[], actorTypes: readonly string[], stepText: string): Suggestion<Id>[] {
  const read = withoutValues(stepText);
  const named = (accepts: (system: SystemSite) => boolean) => systems.filter(accepts).map((system) => namedIn(read, system, actorTypes)).find((name) => name !== undefined);
  const api = named((system) => system.kind === 'ExternalAPI');
  const database = named((system) => DATABASE_KINDS.has(system.kind));
  const other = named((system) => system.kind !== 'ExternalAPI' && !DATABASE_KINDS.has(system.kind) && !NEVER_SET_UP.has(system.kind));
  const scored = rules
    .map((rule) => {
      const words = rule.clues?.exec(read)?.[0];
      const naming = rule.needs === 'externalApi' ? api && { name: api, gain: NAMED_API } : rule.needs === 'database' ? database && { name: database, gain: NAMED_DATABASE } : rule.id === 'otherState' ? other && { name: other, gain: NAMED_OTHER_SYSTEM } : undefined;
      const score = (words === undefined ? 0 : rule.weight) + (naming ? naming.gain : 0);
      return { rule, score, words, names: naming ? naming.name : undefined };
    })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score);
  const apiExplained = scored.find(({ rule, words }) => rule.needs === 'externalApi' && words !== undefined)?.rule.id ?? scored.find(({ rule }) => rule.needs === 'externalApi')?.rule.id;
  return scored.map(({ rule, score, words, names }) => ({
    id: rule.id,
    score,
    because: {
      ...(words === undefined || BARE_WORDS.test(words) ? {} : { words }),
      ...(names === undefined || (rule.needs === 'externalApi' && rule.id !== apiExplained) ? {} : { names }),
    },
  }));
}

/**
 * The suggestion the question starts on, if one can be trusted: none on a tie, none when adding data and a resource in
 * a scope are both suggested, nor when adding data leads on a table's name alone. Both write the row; a name says
 * where it goes, never whether a scope matters, and a wrong answer preselected is followed more than none.
 */
export function startingSuggestion<Id extends string>(suggestions: readonly Suggestion<Id>[], data: Id, resource: Id): Id | undefined {
  const [first, second] = suggestions;
  if (first === undefined) return undefined;
  if (second !== undefined && second.score === first.score) return undefined;
  if (suggestions.some(({ id }) => id === data) && suggestions.some(({ id }) => id === resource)) return undefined;
  if (first.id === data && first.because.words === undefined) return undefined;
  return first.id;
}

/** What a step names of the project's systems, each as the code writes it: a system, or one of its parts. */
export function namedTargetsIn(stepText: string, systems: readonly SystemSite[], actorTypes: readonly string[]): ReadonlySet<string> {
  const read = withoutValues(stepText);
  return new Set(systems.map((system) => namedIn(read, system, actorTypes)).filter((name): name is string => name !== undefined));
}

/** Quoted values and outline placeholders are data, never clues: "order-auto-cancelled" says nothing of credentials. */
function withoutValues(stepText: string): string {
  return stepText.replace(/"[^"]*"|<[^>]*>/g, ' ').replace(/(^|\s)'[^']*'(?=\s|$)/g, ' ');
}

/** The system, or its part, the step names, as the code writes it: `orderDb.tables.order`. An actor's type names no system. */
function namedIn(read: string, system: SystemSite, actorTypes: readonly string[]): string | undefined {
  const text = read.toLowerCase();
  const actors = new Set(actorTypes.map((type) => singular(type.toLowerCase())));
  const mentions = (words: string) => words.length >= 3 && !KIND_WORDS.has(words) && !actors.has(words) && new RegExp(`\\b${escaped(words)}`).test(text);
  const part = (system.parts ?? []).find((candidate) => mentions(singular(wordsOf(candidate.split('.').slice(1).join(' ')))));
  if (part !== undefined) return `${system.variable}.${part}`;
  const canonical = system.canonicalName?.split(':');
  const names = [withoutKindWord(wordsOf(system.variable)), ...(canonical === undefined ? [] : [wordsOf(canonical[0]!), wordsOf(canonical.slice(1).join(' '))])];
  return names.map(singular).some(mentions) ? system.variable : undefined;
}

function wordsOf(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_/.:]+/g, ' ')
    .toLowerCase()
    .trim();
}

function withoutKindWord(words: string): string {
  const parts = words.split(' ');
  return parts.length > 1 && KIND_WORDS.has(parts[parts.length - 1]!) ? parts.slice(0, -1).join(' ') : words;
}

const singular = (words: string) => words.replace(/s$/, '');
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
