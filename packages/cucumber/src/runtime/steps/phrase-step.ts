import { jsonOrText } from '@semantic-cucumber/system/internal';
import { compilePhrase, unknownSlots, type ParsedPhrase, type Slot } from '../../vocabulary/steps/phrase';
import type { LegacyFallback } from './legacy';
import type { SlotTypeCatalog, SlotTypeDefinition } from '../../vocabulary/slots/slot-types';
import { unknownSlotTypesError, type UnknownSlot } from '../../vocabulary/slots/unknown-slot-types';

/** How many actors an operation needs in its phrase: the one it acts on, or at least the one who acts. */
export type ActorRequirement = 'none' | 'one' | 'atMostOne' | 'atLeastOne';

/** What the Gherkin gives a step: its placeholders' values, and the DataTable or DocString attached. */
export interface StepInput {
  readonly values: Readonly<Record<string, unknown>>;
  readonly table?: unknown;
  readonly docString?: unknown;
  /** Told when a callback reads the DataTable or the DocString: one nobody reads is a check that compares nothing. */
  readonly attachmentRead?: () => void;
}

const ATTACHMENT_KEYS = ['table', 'docString'] as const;

/** The callback's object: exactly what the Gherkin says. */
export function namedArgument(input: StepInput): Record<string, unknown> {
  const named: Record<string, unknown> = { ...input.values };
  for (const key of ATTACHMENT_KEYS) {
    if (input[key] === undefined) continue;
    Object.defineProperty(named, key, {
      enumerable: true,
      get: () => {
        input.attachmentRead?.();
        return input[key];
      },
    });
  }
  return named;
}

interface BoundSlot {
  readonly slot: Slot;
  readonly definition?: SlotTypeDefinition;
}

/**
 * A semantic step's phrase, compiled once every type is declared.
 *
 * Until then it only knows its placeholders' names: their types, actors included, are read at
 * `finalize`, when a suite type loaded after the step and the actors of `initSemantics` exist.
 */
export class PhraseStep {
  private bound: readonly BoundSlot[] | undefined;
  private readonly compileChecks: (() => void)[] = [];

  constructor(
    readonly phrase: ParsedPhrase,
    /** `When.ActorPerforms`, as written: what an error quotes. */
    readonly operation: string,
    private actors: ActorRequirement = 'none',
  ) {}

  get slotNames(): readonly string[] {
    return this.phrase.slots.map((slot) => slot.name);
  }

  /** The placeholders no type covers; empty when the phrase can compile. */
  unknownSlots(catalog: SlotTypeCatalog): Slot[] {
    return unknownSlots(this.phrase, (name) => catalog.get(name)?.regexps);
  }

  /** Compiles the phrase, or says why it cannot be played. */
  compile(catalog: SlotTypeCatalog): RegExp {
    const regexp = compilePhrase(this.phrase, (name) => catalog.get(name)?.regexps);
    this.bound = this.phrase.slots.map((slot) => ({
      slot,
      ...(slot.type.kind === 'named' ? { definition: catalog.get(slot.type.name) } : {}),
    }));
    this.refuseMissingActor();
    for (const check of this.compileChecks) check();
    return regexp;
  }

  /** For an operation whose arguments say whether it reads an actor: decided once they are read, checked at compile. */
  requireAtMostOneActor(): void {
    this.actors = 'atMostOne';
  }

  /** A refusal that can only be decided once the whole definition is written, chains included: checked at compile. */
  checkAtCompile(check: () => void): void {
    this.compileChecks.push(check);
  }

  /** The placeholders whose value is an actor, in the order of the phrase. */
  actorSlots(): string[] {
    return this.boundSlots()
      .filter(({ definition }) => definition?.actor === true)
      .map(({ slot }) => slot.name);
  }

  /** The actor an operation acts on: the one its phrase names, undefined when it names none. */
  actorOf(values: Readonly<Record<string, unknown>>): unknown {
    const [name] = this.actorSlots();
    return name === undefined ? undefined : values[name];
  }

  /** In order, since resolving an actor creates it: the first one named is created first. */
  async resolve(raw: readonly unknown[], world: unknown): Promise<Record<string, unknown>> {
    const values: Record<string, unknown> = {};
    const slots = this.boundSlots();
    for (const [index, { slot, definition }] of slots.entries()) {
      const text = raw[index];
      values[slot.name] = definition === undefined || typeof text !== 'string' ? text : await definition.resolve(text, world);
    }
    return values;
  }

  /** The values a former regex captured, in order: an actor was plain text there, so none is resolved. */
  async resolveWithoutActors(raw: readonly unknown[], world: unknown): Promise<unknown[]> {
    const values: unknown[] = [];
    for (const [index, { definition }] of this.boundSlots().entries()) {
      if (definition?.actor === true) continue;
      const text = raw[index];
      values.push(definition === undefined || typeof text !== 'string' ? text : await definition.resolve(text, world));
    }
    return values;
  }

  private boundSlots(): readonly BoundSlot[] {
    if (this.bound === undefined) throw notCompiled(this);
    return this.bound;
  }

  private refuseMissingActor(): void {
    const count = this.actorSlots().length;
    if (this.actors === 'atLeastOne' && count === 0) throw noActor(this);
    if (this.actors === 'one' && count !== 1) throw count === 0 ? noActor(this) : severalActors(this, count);
    if (this.actors === 'atMostOne' && count > 1) throw severalActorsRead(this, count);
  }
}

function notCompiled(step: PhraseStep): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}', …) is played before its phrase is compiled. The library compiles ` +
      'phrases when Cucumber builds its step definitions: is the step run outside of Cucumber?',
  );
}

function noActor(step: PhraseStep): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}', …) names no actor, and the operation acts on one. Write the actor ` +
      "in the phrase, with a type declared in initSemantics: '{customer} cancels …', or '{who:actor} cancels …' for any of them.",
  );
}

function severalActors(step: PhraseStep, count: number): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}', …) names ${count} actors, and the operation acts on one: the ` +
      'library cannot tell which. Name a single actor in the phrase.',
  );
}

function severalActorsRead(step: PhraseStep, count: number): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}', …) names ${count} actors, and the library reads the result of one: ` +
      'it cannot tell whose. Name one actor in the phrase, or none to read what any actor played.',
  );
}

/** Cucumber's record of a step definition: the library replaces its pattern with the compiled phrase. */
export interface StepDefinitionConfig {
  pattern: unknown;
  readonly uri?: string;
  readonly line?: number;
}

/** The semantic steps registered and not yet compiled, with the record Cucumber keeps of each, and the phrases compiled. */
export class PhraseCompilation {
  private pending: { readonly step: PhraseStep; readonly config: StepDefinitionConfig }[] = [];
  private readonly compiled: RegExp[] = [];

  track(step: PhraseStep, config: StepDefinitionConfig | undefined): void {
    if (config !== undefined) this.pending.push({ step, config });
  }

  /**
   * Compiles every phrase into Cucumber's records, or throws a single error before any scenario:
   * every placeholder without a type at once, then any other refusal.
   */
  compileAll(catalog: SlotTypeCatalog): void {
    const pending = this.pending;
    this.pending = [];

    const unknown: UnknownSlot[] = pending.flatMap(({ step, config }) =>
      step.unknownSlots(catalog).map((slot) => ({
        slot,
        phrase: step.phrase.source,
        operation: step.operation,
        ...(config.uri === undefined ? {} : { location: `${config.uri}:${config.line ?? 0}` }),
      })),
    );
    if (unknown.length > 0) throw unknownSlotTypesError(unknown, catalog.known());

    const refusals: string[] = [];
    for (const { step, config } of pending) {
      try {
        const regexp = step.compile(catalog);
        this.compiled.push(regexp);
        config.pattern = withPhrase(regexp, step.phrase.source);
      } catch (error) {
        refusals.push(`${(error as Error).message}${config.uri === undefined ? '' : `\n  ${config.uri}:${config.line ?? 0}`}`);
      }
    }
    if (refusals.length > 0) throw new Error(refusals.join('\n\n'));
  }

  /** Whether a Gherkin step is played by one of the compiled semantic phrases. */
  recognizes(text: string): boolean {
    return this.compiled.some((regexp) => regexp.test(text));
  }
}

const PHRASE = Symbol.for('semantic-cucumber.phrase');

/** The compiled regex keeps the phrase it comes from: what the run and the report know the step by. */
function withPhrase(regexp: RegExp, phrase: string): RegExp {
  Object.defineProperty(regexp, PHRASE, { value: phrase, enumerable: false });
  return regexp;
}

/** The phrase a step definition was written with: itself, or the source of a compiled phrase. */
export function phraseOf(pattern: unknown): string | undefined {
  if (typeof pattern === 'string') return pattern;
  const phrase = (pattern as { [PHRASE]?: unknown } | undefined)?.[PHRASE];
  return typeof phrase === 'string' ? phrase : undefined;
}

interface FinalizingBuilder {
  finalize: (...args: never[]) => unknown;
  readonly stepDefinitionConfigs?: readonly StepDefinitionConfig[];
}

const COMPILATIONS = Symbol.for('semantic-cucumber.phraseCompilations');

type Compilations = Map<PhraseCompilation, () => SlotTypeCatalog>;

/**
 * Compiles the phrases right before Cucumber builds its step definitions. `finalize` is wrapped
 * once per builder, and compiles every compilation installed on it: the library may be loaded
 * twice (a link, a copy), each copy with its own steps.
 */
export function compilingBeforeFinalize(builder: unknown, compilation: PhraseCompilation, catalog: () => SlotTypeCatalog): void {
  const target = builder as FinalizingBuilder & { [COMPILATIONS]?: Compilations };
  if (typeof target?.finalize !== 'function') return;

  const installed = target[COMPILATIONS];
  if (installed !== undefined) {
    installed.set(compilation, catalog);
    return;
  }

  const compilations: Compilations = new Map([[compilation, catalog]]);
  target[COMPILATIONS] = compilations;
  const finalize = target.finalize;
  target.finalize = function (this: unknown, ...args: never[]): unknown {
    for (const [pending, catalogOf] of compilations) pending.compileAll(catalogOf());
    return finalize.apply(this, args);
  };
}

/** The record Cucumber just pushed for this phrase, if it is the last one. */
export function lastRegistered(builder: unknown, pattern: string): StepDefinitionConfig | undefined {
  const configs = (builder as Partial<FinalizingBuilder> | undefined)?.stepDefinitionConfigs;
  const last = configs?.[configs.length - 1];
  return last?.pattern === pattern ? last : undefined;
}

export type StepBody = (this: unknown, input: StepInput) => unknown;

type CucumberCallback = (error?: unknown, result?: unknown) => void;

/**
 * The code Cucumber calls: its captures, then the attachment if the step has one, then `done`.
 *
 * Cucumber accepts `captures` or `captures + 1` arguments, plus one when the step has a DataTable
 * or a DocString, and the definition cannot know which. With `captures + 1`, a step without
 * attachment is called in callback style, and one with in promise style: the boundary answers both.
 */
export function atCucumberBoundary(step: PhraseStep, body: StepBody, legacy?: LegacyFallback): (...args: unknown[]) => unknown {
  const slotCount = step.phrase.slots.length;

  const boundary = function (this: unknown, ...args: unknown[]): unknown {
    const done = typeof args[args.length - 1] === 'function' ? (args.pop() as CucumberCallback) : undefined;
    const raw = args.slice(0, slotCount);
    const attachment = args.length > slotCount ? args[slotCount] : undefined;

    const outcome =
      legacy?.applies() === true
        ? legacy.play(this, raw, attachment)
        : step.resolve(raw, this).then((values) => refusingUnreadAttachment(step, { values, ...attachmentOf(attachment) }, (input) => body.call(this, input)));
    if (done === undefined || attachment !== undefined) return outcome;

    outcome.then(
      (result) => done(undefined, result),
      (error: unknown) => done(error ?? new Error(`${step.operation}('${step.phrase.source}') failed without a reason.`)),
    );
    return undefined;
  };

  Object.defineProperty(boundary, 'length', { value: slotCount + 1 });
  return boundary;
}

const UNPLAYED: readonly unknown[] = ['pending', 'skipped'];

/** A DataTable or a DocString nobody reads would let the step pass whatever it says. */
async function refusingUnreadAttachment(step: PhraseStep, input: StepInput, play: (input: StepInput) => unknown): Promise<unknown> {
  const key = ATTACHMENT_KEYS.find((attached) => input[attached] !== undefined);
  if (key === undefined) return play(input);
  let read = false;
  const result = await play({ ...input, attachmentRead: () => (read = true) });
  if (read || UNPLAYED.includes(result)) return result;
  throw new Error(
    `${step.operation}('${step.phrase.source}') is played with a ${key === 'table' ? 'DataTable' : 'DocString'}, but no callback reads it, ` +
      `so nothing is compared with it. If this operation takes a callback, read it there, as (…, { ${key} }) => …. Otherwise remove it from the step.`,
  );
}

function attachmentOf(attachment: unknown): { table?: unknown; docString?: unknown } {
  if (attachment === undefined) return {};
  // JSON when it parses, the raw text otherwise (text, SQL): the rule of a body without a type.
  if (typeof attachment === 'string') return { docString: jsonOrText(attachment) };
  return { table: attachment };
}

