import type { Instant } from '../../vocabulary/time/instant';
import type { Duration } from '../../vocabulary/time/duration';
import type { DataTable } from '@cucumber/cucumber';
import type { Actor } from '../actors/actor';
import type { MakesGestures, UIActor } from '../actors/actor-acts';
import type { ActorType } from '../actors/actor-registry';

/**
 * The actors of the project, by type name: `{customer}` holds a `Customer`.
 *
 * Empty in the library. The project's generated file, `semantics/semantic-types.generated.ts`,
 * augments it from the actors declared in `initSemantics`.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SemanticActors {}

/** The project's other named types: those its `defineParameterType` declares. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SemanticTypes {}

/**
 * The suite's types the generator could not type (a transformer it does not read): known by name,
 * so a placeholder naming one is accepted, and left for the suite to declare in `SemanticTypes`.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SemanticTypeNames {}

/** The message factories the channels of the project declare (`messageFactories`), by name. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SemanticMessageFactories {}

/** A factory an event names: one its channels declare, any name before the generated file says which. */
export type MessageFactoryName = [keyof SemanticMessageFactories] extends [never] ? string : keyof SemanticMessageFactories & string;

/**
 * Set by the generated file: its absence tells a compilation that never loaded it — a command or
 * an editor that skips `semantics/` — from a placeholder naming a type that does not exist.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SemanticTypesLoaded {}

/** `{actor}`: any of the declared actors, the base class before any is declared. */
type AnyDeclaredActor = [keyof SemanticActors] extends [never] ? Actor : SemanticActors[keyof SemanticActors];

/** The types the library and Cucumber provide. */
interface BaseTypes {
  int: number;
  float: number;
  word: string;
  string: string;
  text: string;
  double: number;
  bigdecimal: string;
  biginteger: bigint;
  byte: number;
  short: number;
  long: number;
  actor: AnyDeclaredActor;
  actorName: string;
  actorType: ActorType;
  instant: Instant;
  duration: Duration;
  scope: string;
  resource: string;
}

type Trim<S extends string> = S extends ` ${infer Rest}` ? Trim<Rest> : S extends `${infer Rest} ` ? Trim<Rest> : S;

type Options<S extends string> = S extends `${infer Option}|${infer Rest}` ? Trim<Option> | Options<Rest> : Trim<S>;

/** A typo, or a type declared since the file was written: the second has a remedy the editor alone cannot give. */
type UnknownTypeMessage = 'no type named (a typo, or one declared since: run semantic-cucumber check)';

/**
 * The error a step gets when the generated types are left out of its compilation: what to do, the only text
 * an editor prints of a type, with the unknown type as its value. ASCII only: an editor escapes the rest.
 */
type TypesNotLoadedMessage =
  'semantic types not loaded: semantic-cucumber check writes them and names the command that loads semantics/**/!(*.test).ts with the steps';

/**
 * What a placeholder of this type holds: a choice is the union of its options, an unknown type `unknown`.
 * When the generated types are not loaded, the unknown type holds the reason instead, written out rather
 * than aliased so that the editor prints it: what the step then does with it (`customer.performs(…)`)
 * fails on a type that names the cause, not on `unknown`.
 */
type SlotValue<Type extends string> = Type extends `(${infer Choice})`
  ? Options<Choice>
  : Type extends keyof SemanticActors
    ? SemanticActors[Type]
    : Type extends keyof SemanticTypes
      ? SemanticTypes[Type]
      : Type extends keyof BaseTypes
        ? BaseTypes[Type]
        : [keyof SemanticTypesLoaded] extends [never]
          ? { readonly [Message in TypesNotLoadedMessage]: Type }
          : unknown;

type Slot<Inside extends string> = Inside extends `${infer Name}:${infer Type}`
  ? { [Key in Trim<Name>]: SlotValue<Trim<Type>> }
  : { [Key in Trim<Inside>]: SlotValue<Trim<Inside>> };

type Slots<Phrase extends string> = Phrase extends `${string}{${infer Inside}}${infer Rest}` ? Slot<Inside> & Slots<Rest> : unknown;

type Simplify<T> = { [Key in keyof T]: T[Key] } & {};

/**
 * What the Gherkin attaches to a step, under the keys the callback's object reserves. Typed as
 * present, as Cucumber types its positional argument: a step reading them has one attached, and
 * at runtime the key exists only when the Gherkin attaches it.
 */
export interface Attachment {
  readonly table: DataTable;
  /** Parsed when it is JSON, the raw text otherwise: its shape is the step's to know. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly docString: any;
}

/**
 * The callback's object for a phrase: one key per placeholder, typed by its type.
 *
 * A literal phrase is typed completely. A phrase built at runtime cannot be read: the object is
 * then open, or given explicitly — `When.ActorPerforms<{ order: Order }>(…)`.
 */
export type Named<Phrase> = Phrase extends string
  ? string extends Phrase
    ? Readonly<Record<string, unknown>> & Attachment
    : Simplify<Slots<Phrase> & Attachment>
  : Phrase & Attachment;

type Given<Value, Act> = Value extends Actor ? (Act extends MakesGestures ? UIActor<Value> : Value & Act) : Value;

/** The callback's object of a step that gives its actors something to do or to read: their class says neither. */
export type NamedGiving<Phrase, Act> = { [Key in keyof Named<Phrase>]: Given<Named<Phrase>[Key], Act> };

type KnownType = keyof SemanticActors | keyof SemanticTypes | keyof SemanticTypeNames | keyof BaseTypes;

type TypeNameOf<Inside extends string> = Inside extends `${string}:${infer Type}` ? Trim<Type> : Trim<Inside>;

/** The type names of a phrase that no type declares: a choice `(a|b)` names none. */
type UnknownTypes<Phrase extends string> = Phrase extends `${string}{${infer Inside}}${infer Rest}`
  ? (TypeNameOf<Inside> extends `(${string})` | KnownType ? never : TypeNameOf<Inside>) | UnknownTypes<Rest>
  : never;

/**
 * The phrase parameter: a literal to read, or any string when the object is given explicitly.
 *
 * A literal naming a type that does not exist is refused in the editor: it is
 * not assignable to itself plus the names it lacks, which the error message shows. Without the
 * generated file, no declared type is known: the message says to load it, not that a name is wrong.
 */
export type PhraseOf<Phrase> = Phrase extends string
  ? string extends Phrase
    ? string
    : [UnknownTypes<Phrase>] extends [never]
      ? Phrase
      : [keyof SemanticTypesLoaded] extends [never]
        ? Phrase & { readonly [Message in TypesNotLoadedMessage]: UnknownTypes<Phrase> }
        : Phrase & { readonly [Message in UnknownTypeMessage]: UnknownTypes<Phrase> }
  : string;
