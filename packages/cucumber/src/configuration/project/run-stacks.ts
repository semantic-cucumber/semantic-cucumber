
/** Where the run leaves the stacks it plays: the report reads it, a suite may too. */
export const STACK_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_STACK';

/** The tag filter the stacks and `--tags` put on the run, and how many scenarios it leaves out of how many. */
export const FILTER_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_FILTER';
export const DECLARED_SCENARIOS_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_DECLARED_SCENARIOS';

/** With `--all-scenarios`: the stack's expression, which the report evaluates to mark the migrated scenarios. */
export const MIGRATION_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_MIGRATION';

/**
 * A variable of a stack: a value, or a list that adds up when stacks are combined —
 * `COMPOSE_PROFILES: ["postgres"]` and `["rabbit"]` give `postgres,rabbit`.
 */
export type StackValue = string | readonly string[];

/** One stack of `semantic-cucumber.json`: the variables it hands to `env.up` and to the suite. */
export interface StackDeclaration {
  readonly vars: Readonly<Record<string, StackValue>>;
  /**
   * The scenarios this stack plays, as a Cucumber tag expression — `"@migrated"` for a migration
   * under way. Its tag names are the corpus's own.
   */
  readonly tags?: string;
}

export interface StackSettings {
  readonly stacks?: Readonly<Record<string, StackDeclaration>>;
  /** The stacks played when the command line names none. */
  readonly defaultStack?: string | readonly string[];
  /** What `--stack all` plays, one run each: a stack, or stacks combined. Each declared stack alone by default. */
  readonly matrix?: readonly (string | readonly string[])[];
}

/** The name `--stack` takes to play every entry of the matrix, one run each. */
const ALL_STACKS = 'all';

/** The stacks a run plays, combined: what the report names, and the variables it sets. */
export interface ResolvedStack {
  readonly names: readonly string[];
  readonly label: string;
  readonly vars: Readonly<Record<string, string>>;
  /** The scenarios the combined stacks play: each stack's expression, all of them at once. */
  readonly tags?: string;
}

/**
 * The stacks of a run, combined into one set of variables. The library knows nothing of
 * what a variable means: a list adds up, a value set by two stacks is a conflict — two engines
 * on the same axis by mistake — and is refused rather than overridden in silence.
 *
 * Without declared stacks, nothing changes: undefined, unless the command line asked for one.
 */
export function resolveStack(settings: StackSettings, requested: readonly string[] | undefined): ResolvedStack | undefined {
  const declared = settings.stacks ?? {};
  const known = Object.keys(declared);
  if (known.length === 0) {
    if (requested === undefined) return undefined;
    throw new Error(`--stack ${requested.join(',')} is given, but semantic-cucumber.json declares no "stacks".`);
  }

  const names = unique(requested ?? asList(settings.defaultStack));
  if (names.length === 0) {
    throw new Error(`Choose a stack: --stack <${known.join('|')}>, or "defaultStack" in semantic-cucumber.json.`);
  }
  const unknown = names.filter((name) => declared[name] === undefined);
  if (unknown.length > 0) {
    throw new Error(`Unknown stack ${unknown.map((name) => `"${name}"`).join(', ')}. Declared: ${known.join(', ')}.`);
  }

  const tags = allOf(names.map((name) => declared[name]?.tags));
  return { names, label: names.join(' + '), vars: combinedVariables(names, declared), ...(tags !== undefined ? { tags } : {}) };
}

/**
 * Tag expressions that must all hold, as one: `(@migrated) and (not @slow)`. Combined stacks
 * play what each of them can, and a `--tags` given by hand narrows the stack, never widens it.
 */
export function allOf(expressions: readonly (string | undefined)[]): string | undefined {
  const given = unique(expressions.map((expression) => expression?.trim() ?? '').filter((expression) => expression !== ''));
  if (given.length <= 1) return given[0];
  return given.map((expression) => `(${expression})`).join(' and ');
}

/** The filter `run` left in the environment, read back by the report; undefined when the run was not filtered. */
export function runFilterOf(tags: string | undefined, declared: string | undefined): RunFilter | undefined {
  const count = Number(declared);
  if (tags === undefined || tags === '' || !Number.isInteger(count) || count < 0) return undefined;
  return { tags, declared: count };
}

/**
 * The runs `--stack all` plays: the declared `matrix`, or each stack alone. Each entry is resolved
 * up front, so that a conflict in the third one is said before the first one raises an environment.
 */
export function stackMatrixOf(settings: StackSettings): readonly ResolvedStack[] {
  const declared = Object.keys(settings.stacks ?? {});
  if (declared.length === 0) throw new Error(`--stack ${ALL_STACKS} is given, but semantic-cucumber.json declares no "stacks".`);
  if (declared.includes(ALL_STACKS)) {
    throw new Error(`A stack cannot be named "${ALL_STACKS}": --stack ${ALL_STACKS} plays every stack, one run each.`);
  }
  const entries = settings.matrix ?? declared.map((name) => [name]);
  if (entries.length === 0) throw new Error('semantic-cucumber.json: "matrix" is empty; it lists the stacks --stack all plays.');
  return entries.map((entry) => resolveStack(settings, asList(entry)) as ResolvedStack);
}

/** True when the command line asks for every stack of the matrix. */
export function playsAllStacks(requested: readonly string[] | undefined): boolean {
  return requested?.length === 1 && requested[0] === ALL_STACKS;
}

/**
 * A stack whose tags the default one does not share plays part of the suite as the project plays it every day: its
 * model must not replace the suite's, nor its run the one the registry keeps. `--all-scenarios` lifts its tags.
 */
export function stackNarrowsTheSuite(settings: StackSettings, requested: readonly string[] | undefined, allScenarios: boolean): boolean {
  if (allScenarios || requested === undefined || playsAllStacks(requested)) return false;
  const played = resolveStack(settings, requested)?.tags;
  return played !== undefined && played !== defaultStackTagsOf(settings);
}

function defaultStackTagsOf(settings: StackSettings): string | undefined {
  try {
    return resolveStack(settings, undefined)?.tags;
  } catch {
    return undefined;
  }
}

/** `"postgres,rabbit"` → `["postgres", "rabbit"]`: the shape `--stack` takes on the command line. */
export function stackNamesOf(option: string | undefined): readonly string[] | undefined {
  if (option === undefined) return undefined;
  const names = option.split(',').map((name) => name.trim()).filter((name) => name !== '');
  return names.length === 0 ? undefined : names;
}

function combinedVariables(
  names: readonly string[],
  declared: Readonly<Record<string, StackDeclaration>>,
): Record<string, string> {
  const combined = new Map<string, { readonly items: readonly string[]; readonly list: boolean; readonly stack: string }>();

  for (const name of names) {
    for (const [variable, value] of Object.entries(declared[name]?.vars ?? {})) {
      const previous = combined.get(variable);
      const list = Array.isArray(value);
      if (previous !== undefined && !(previous.list && list)) throw conflict(variable, previous.stack, name);
      const items = list ? (value as readonly string[]) : [value as string];
      combined.set(variable, { items: unique([...(previous?.items ?? []), ...items]), list, stack: previous?.stack ?? name });
    }
  }

  return Object.fromEntries([...combined].map(([variable, { items }]) => [variable, items.join(',')]));
}

function conflict(variable: string, first: string, second: string): Error {
  return new Error(
    `${variable} is set by both stacks "${first}" and "${second}": they cannot be played together. ` +
      'A list value (["…"]) adds up across stacks; a single value belongs to one stack only.',
  );
}

function asList(value: string | readonly string[] | undefined): readonly string[] {
  if (value === undefined) return [];
  return typeof value === 'string' ? [value] : value;
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items)];
}

/** A run narrowed by tags: its expression, and how many scenarios the suite declares without it. */
export interface RunFilter {
  readonly tags: string;
  readonly declared: number;
}
