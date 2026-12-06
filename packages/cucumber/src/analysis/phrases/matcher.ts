import {
  CucumberExpression,
  ParameterType,
  ParameterTypeRegistry,
  RegularExpression,
} from '@cucumber/cucumber-expressions';
import { actorExpression, actorTypeAlternation, NAMED_ACTOR } from '../../vocabulary/steps/actor-expression';
import { builtInSlotPatterns, builtInStaticValue } from '../../vocabulary/slots/built-in-slot-types';
import { isInstantText } from '../../vocabulary/time/instant-text';
import { SEMANTIC_GROUPS } from '../../vocabulary/steps/convention';
import { compilePhrase, parsePhrase, type ParsedPhrase, type Slot } from '../../vocabulary/steps/phrase';
import type { StepPattern } from '../../vocabulary/steps/step-pattern';
import type { ParameterTypeDeclaration } from '../../vocabulary/steps/suite-definitions';
import { escapeRegExp } from '../../support/escape-regexp';

/**
 * What a placeholder no type covers becomes. `unmatched`: the phrase compiles to nothing, the static
 * analysis prefers saying nothing over a guess. `lenient`: it matches one or more words, for the
 * runtime, where a system watched once too often costs a fingerprint and a missed one fails a Then.
 */
export type UnknownTypePolicy = 'unmatched' | 'lenient';

const LENIENT_PLACEHOLDER = '[^\\s]+(?: [^\\s]+)*?';

const SHARED_MATCHERS_KEPT = 8;

/**
 * Keyed by the phrase itself, or a regular expression by its source: two analyses read two `RegExp` of one source. A key
 * built by concatenation would be hashed anew at each of the analysis' million lookups.
 */
class PatternMap<Value> {
  private readonly byPhrase = new Map<string, Value>();
  private readonly bySource = new Map<string, Value>();

  get(pattern: StepPattern): Value | undefined {
    return typeof pattern === 'string' ? this.byPhrase.get(pattern) : this.bySource.get(pattern.source);
  }

  set(pattern: StepPattern, value: Value): void {
    if (typeof pattern === 'string') this.byPhrase.set(pattern, value);
    else this.bySource.set(pattern.source, value);
  }
}

export interface StepMatch {
  /** In the expression's order. */
  readonly values: readonly string[];
}

/** The value of an `{instant}` of a phrase, where the step writes it, and whether it reads as an instant. */
export interface WrittenInstant {
  readonly start: number;
  readonly end: number;
  readonly written: string;
  readonly readable: boolean;
}

interface CompiledPhrase {
  readonly expression: RegularExpression;
  readonly phrase: ParsedPhrase;
}

type Compiled = CompiledPhrase | CucumberExpression | RegularExpression;

/**
 * Matches exactly as the run does: a phrase is compiled by the library's compiler, the one that produces the
 * regex given to Cucumber, since a checker that disagrees with the engine is useless. Only an expression the phrase
 * grammar refuses (`{}` of a bare Cucumber step) goes through Cucumber.
 */
export class StepMatcher {
  private static readonly sharedByConfiguration = new Map<string, StepMatcher>();
  private readonly registry = new ParameterTypeRegistry();
  private readonly compiled = new PatternMap<Compiled | null>();
  private readonly answers = new PatternMap<Map<string, StepMatch | null>>();
  private readonly guessed = new Set<string>();
  private readonly valueExpressions = new Map<string, CucumberExpression>();
  private readonly actorTypes: ReadonlySet<string>;
  private readonly openInstants = new Map<string, CompiledPhrase | null>();

  /**
   * @param declared Parameter types the project defines, read from its code.
   * @param actorTypes The actor types declared in `initSemantics`.
   */
  constructor(
    declared: readonly ParameterTypeDeclaration[] = [],
    actorTypes: readonly string[] = [],
    private readonly unknownTypePolicy: UnknownTypePolicy = 'unmatched',
  ) {
    for (const { name, regexp } of declared) this.register(name, regexp);
    this.actorTypes = new Set(actorTypes);
  }

  /**
   * The matcher of these types and this policy, kept between calls: every pass of an analysis, and the analyses an
   * editor runs at each keystroke, match the same texts to the same phrases — compiled once, answered once.
   */
  static shared(declared: readonly ParameterTypeDeclaration[] = [], actorTypes: readonly string[] = [], unknownTypePolicy: UnknownTypePolicy = 'unmatched'): StepMatcher {
    const key = JSON.stringify([declared.map(({ name, regexp }) => [name, regexp]), actorTypes, unknownTypePolicy]);
    const kept = StepMatcher.sharedByConfiguration.get(key) ?? new StepMatcher(declared, actorTypes, unknownTypePolicy);
    StepMatcher.sharedByConfiguration.delete(key);
    StepMatcher.sharedByConfiguration.set(key, kept);
    if (StepMatcher.sharedByConfiguration.size > SHARED_MATCHERS_KEPT) StepMatcher.sharedByConfiguration.delete(StepMatcher.sharedByConfiguration.keys().next().value ?? '');
    return kept;
  }

  matches(text: string, pattern: StepPattern): boolean {
    return this.match(text, pattern) !== undefined;
  }

  match(text: string, pattern: StepPattern): StepMatch | undefined {
    let answers = this.answers.get(pattern);
    if (answers === undefined) {
      answers = new Map();
      this.answers.set(pattern, answers);
    }
    const known = answers.get(text);
    if (known !== undefined) return known ?? undefined;
    const answer = this.matchAnew(text, pattern);
    answers.set(text, answer ?? null);
    return answer;
  }

  private matchAnew(text: string, pattern: StepPattern): StepMatch | undefined {
    const compiled = this.compile(pattern);
    if (compiled === undefined) return undefined;

    try {
      if ('phrase' in compiled) return this.matchPhrase(text, compiled);
      const args = compiled.match(text);
      if (args === null) return undefined;
      return { values: args.map((argument) => String(argument.getValue(null))) };
    } catch {
      // A parameter type the analysis could not read: claim nothing rather than conclude wrongly.
      return undefined;
    }
  }

  /** The type names of this pattern's placeholders that no declared type covers — guessed under the lenient policy. */
  unknownTypes(pattern: StepPattern): string[] {
    if (typeof pattern !== 'string') return [];
    this.compile(pattern);

    return phraseSlots(pattern)
      .map((slot) => slot.typeName)
      .filter((name): name is string => name !== undefined && (this.guessed.has(name) || this.patternsOf(name) === undefined));
  }

  /**
   * The `{instant}` values of a phrase the text matches once those values may be any text: an instant misspelt is
   * then told apart from a step no definition reads. Undefined when the phrase has no instant or the text is no
   * reading of it.
   */
  writtenInstants(text: string, pattern: StepPattern): WrittenInstant[] | undefined {
    if (typeof pattern !== 'string') return undefined;
    const compiled = this.compileWithOpenInstants(pattern);
    const args = compiled?.expression.match(text) ?? null;
    if (compiled === undefined || args === null) return undefined;
    return args.flatMap((argument, index): WrittenInstant[] => {
      const slot = compiled.phrase.slots[index];
      const { value, start, end } = argument.group;
      if (slot?.type.kind !== 'named' || slot.type.name !== 'instant' || value === undefined || start === undefined || end === undefined) return [];
      return [{ start, end, written: value, readable: isInstantText(value) }];
    });
  }

  private compileWithOpenInstants(pattern: string): CompiledPhrase | undefined {
    if (!this.openInstants.has(pattern)) this.openInstants.set(pattern, this.compileOpeningInstants(pattern) ?? null);
    return this.openInstants.get(pattern) ?? undefined;
  }

  private compileOpeningInstants(pattern: string): CompiledPhrase | undefined {
    const phrase = readPhrase(pattern);
    // A suite's own instant type reads its own grammar, which the library cannot advise on.
    if (this.registry.lookupByTypeName('instant') !== undefined) return undefined;
    if (phrase === undefined || !phrase.slots.some((slot) => slot.type.kind === 'named' && slot.type.name === 'instant')) return undefined;
    try {
      this.coverUnknownTypes(phrase);
      const regexp = compilePhrase(phrase, (name) => (name === 'instant' ? ['.+'] : this.patternsOf(name)));
      return { expression: new RegularExpression(regexp, new ParameterTypeRegistry()), phrase };
    } catch {
      return undefined;
    }
  }

  isActorType(typeName: string | undefined): boolean {
    return typeName === 'actor' || (typeName !== undefined && this.actorTypes.has(typeName));
  }

  private matchPhrase(text: string, { expression, phrase }: CompiledPhrase): StepMatch | undefined {
    const args = expression.match(text);
    if (args === null) return undefined;
    return {
      values: args.map((argument, index) => this.valueOf(phrase.slots[index], String(argument.getValue(null) ?? ''))),
    };
  }

  /** A quoted string is read without its quotes, as the runtime gives it to the callback. */
  private valueOf(slot: Slot | undefined, raw: string): string {
    if (slot?.type.kind !== 'named') return raw;
    const type = this.registry.lookupByTypeName(slot.type.name);
    if (type === undefined) return builtInStaticValue(slot.type.name, raw) ?? raw;
    if (this.guessed.has(slot.type.name)) return raw;
    const value = this.valueExpressionOf(slot.type.name).match(raw)?.[0]?.getValue(null);
    return value === undefined || value === null ? raw : String(value);
  }

  /** Compiling an expression parses its regular expression: once per type, not once per value read. */
  private valueExpressionOf(typeName: string): CucumberExpression {
    let expression = this.valueExpressions.get(typeName);
    if (expression === undefined) {
      expression = new CucumberExpression(`{${typeName}}`, this.registry);
      this.valueExpressions.set(typeName, expression);
    }
    return expression;
  }

  /** What a type recognises, as the runtime's catalog says it (`slot-types.ts`). */
  private patternsOf(name: string): readonly string[] | undefined {
    if (name === 'text') return ['.*'];
    if (name === 'actorName') return [NAMED_ACTOR];
    if (this.actorTypes.size > 0) {
      if (name === 'actor') return [actorExpression([...this.actorTypes])];
      if (name === 'actorType') return [actorTypeAlternation([...this.actorTypes])];
      if (this.actorTypes.has(name)) return [escapeRegExp(name), NAMED_ACTOR];
    }
    return this.registry.lookupByTypeName(name)?.regexpStrings ?? builtInSlotPatterns(name);
  }

  private register(name: string, regexp: string): void {
    try {
      this.registry.defineParameterType(
        new ParameterType(name, regexp, String, (value: string) => value, true, false),
      );
    } catch {
      // Already known, or a reserved name: keep what exists.
    }
  }

  /** `undefined` when the phrase does not compile: a type static reading does not know. */
  private compile(pattern: StepPattern): Compiled | undefined {
    const known = this.compiled.get(pattern);
    if (known !== undefined) return known ?? undefined;

    const compiled = this.compileAnew(pattern);
    this.compiled.set(pattern, compiled ?? null);
    return compiled;
  }

  private compileAnew(pattern: StepPattern): Compiled | undefined {
    try {
      if (pattern instanceof RegExp) return new RegularExpression(pattern, this.registry);

      const phrase = readPhrase(pattern);
      if (phrase === undefined) return new CucumberExpression(pattern, this.registry);

      this.coverUnknownTypes(phrase);
      const regexp = compilePhrase(phrase, (name) => this.patternsOf(name));
      return { expression: new RegularExpression(regexp, new ParameterTypeRegistry()), phrase };
    } catch {
      return undefined;
    }
  }

  /**
   * The library's semantic names (`{verb}`, `{outcome}`…) stay readable before their type exists;
   * under the lenient policy, any unknown type matches one or more words.
   */
  private coverUnknownTypes(phrase: ParsedPhrase): void {
    for (const slot of phrase.slots) {
      if (slot.type.kind !== 'named' || this.patternsOf(slot.type.name) !== undefined) continue;
      const semantic = (SEMANTIC_GROUPS as readonly string[]).includes(slot.type.name);
      if (!semantic && this.unknownTypePolicy !== 'lenient') continue;
      if (!semantic) this.guessed.add(slot.type.name);
      this.register(slot.type.name, LENIENT_PLACEHOLDER);
    }
  }
}

function readPhrase(pattern: string): ParsedPhrase | undefined {
  try {
    return parsePhrase(pattern);
  } catch {
    return undefined;
  }
}

/** A placeholder as the analysis reads it: its name, and its type when it has a named one. */
export interface PhraseSlot {
  readonly name: string;
  readonly typeName?: string;
}

/** The placeholders of a phrase, in order; a Cucumber expression the grammar refuses reads as Cucumber's `{type}`. */
export function phraseSlots(expression: string): PhraseSlot[] {
  const phrase = readPhrase(expression);
  if (phrase === undefined) {
    return [...expression.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map((match) => ({ name: match[1] ?? '', typeName: match[1] ?? '' }));
  }
  return phrase.slots.map((slot) => ({ name: slot.name, ...(slot.type.kind === 'named' ? { typeName: slot.type.name } : {}) }));
}

/** The keys of the callback's object, in order. */
export function parameterNames(expression: string): string[] {
  return phraseSlots(expression).map((slot) => slot.name);
}
