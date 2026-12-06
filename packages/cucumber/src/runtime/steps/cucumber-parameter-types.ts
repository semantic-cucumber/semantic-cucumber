import { phraseOf } from './phrase-step';
import type { RegexStepDefinition, SuiteParameterType, ParameterTypeDeclaration, KnownDefinition } from '../../vocabulary/steps/suite-definitions';

interface RegisteredParameterType {
  readonly name?: string;
  readonly regexpStrings?: readonly string[];
  readonly builtin?: boolean;
}

interface RegisteredStepDefinition {
  readonly pattern?: unknown;
  readonly uri?: string;
  readonly line?: number;
}

interface ParameterTypeSource {
  readonly parameterTypeRegistry?: { readonly parameterTypes?: Iterable<RegisteredParameterType> };
  readonly stepDefinitionConfigs?: readonly RegisteredStepDefinition[];
}

/** The semantic phrases registered, as their authors wrote them. */
export function semanticPhrases(builder: unknown): string[] {
  const configs = (builder as ParameterTypeSource | undefined)?.stepDefinitionConfigs ?? [];
  return configs.flatMap(({ pattern }) => {
    const phrase = pattern instanceof RegExp ? phraseOf(pattern) : undefined;
    return phrase === undefined ? [] : [phrase];
  });
}

/**
 * The parameter types Cucumber itself registered, whoever defined them and through whichever import.
 *
 * Read from Cucumber's support code builder rather than by wrapping `defineParameterType`: a suite
 * (and the lib's own codemod) imports it from `@cucumber/cucumber` directly, which no wrapper sees.
 * The registry is private to Cucumber: when absent, the caller falls back to lenient matching.
 * Copied as name and regexp, never as objects: Cucumber may resolve its own cucumber-expressions.
 */
export function registeredParameterTypes(builder: unknown): ParameterTypeDeclaration[] {
  const registry = (builder as ParameterTypeSource | undefined)?.parameterTypeRegistry;
  const types = registry?.parameterTypes;
  if (types === undefined) return [];

  const declarations: ParameterTypeDeclaration[] = [];
  for (const { name, regexpStrings } of types) {
    if (name === undefined || name === '' || regexpStrings === undefined || regexpStrings.length === 0) continue;
    declarations.push({ name, regexp: alternation(regexpStrings) });
  }

  return declarations;
}

function alternation(regexps: readonly string[]): string {
  return regexps.length === 1 ? (regexps[0] ?? '') : regexps.map((regexp) => `(?:${regexp})`).join('|');
}

/** The parameter types the suite declared: neither Cucumber's built-in ones nor those the library declares. */
export function suiteParameterTypes(builder: unknown, isLibraryType: (name: string) => boolean): SuiteParameterType[] {
  const types = (builder as ParameterTypeSource | undefined)?.parameterTypeRegistry?.parameterTypes;
  if (types === undefined) return [];

  const suite: SuiteParameterType[] = [];
  for (const { name, regexpStrings, builtin } of types) {
    if (builtin === true || name === undefined || name === '' || isLibraryType(name) || regexpStrings === undefined) continue;
    suite.push({ name, regexps: regexpStrings });
  }
  return suite;
}

/** The steps the suite registered with a regular expression, read from the same private builder. */
export function regexStepDefinitions(builder: unknown): RegexStepDefinition[] {
  const configs = (builder as ParameterTypeSource | undefined)?.stepDefinitionConfigs ?? [];
  // A compiled phrase is a regex too, but its groups cannot coincide with a type.
  return configs.flatMap(({ pattern, uri, line }) =>
    pattern instanceof RegExp && phraseOf(pattern) === undefined ? [{ pattern, file: uri ?? 'unknown', line: line ?? 0 }] : [],
  );
}

/**
 * Every step definition registered, told semantic by its compiled phrase. An old definition written
 * as a Cucumber expression is matched by `matches`, the run's own matcher.
 */
export function registeredDefinitions(builder: unknown, matches: (text: string, pattern: string | RegExp) => boolean): KnownDefinition[] {
  const configs = (builder as ParameterTypeSource | undefined)?.stepDefinitionConfigs ?? [];
  return configs.flatMap(({ pattern, uri, line }) => {
    if (!(pattern instanceof RegExp) && typeof pattern !== 'string') return [];
    const phrase = pattern instanceof RegExp ? phraseOf(pattern) : undefined;
    const source = phrase ?? (pattern instanceof RegExp ? `/${pattern.source}/` : pattern);
    return [
      {
        site: { source, file: uri ?? 'unknown', line: line ?? 0 },
        semantic: phrase !== undefined,
        matches: (text: string) => (pattern instanceof RegExp ? pattern.test(text) : matches(text, pattern)),
      },
    ];
  });
}

/** Cucumber's own registry, to ask it which type takes a regex group. */
export function cucumberRegistry(builder: unknown): unknown {
  return (builder as ParameterTypeSource | undefined)?.parameterTypeRegistry;
}
