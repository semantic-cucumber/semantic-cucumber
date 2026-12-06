import { dialects, type Dialect } from '@cucumber/gherkin';

export type GherkinHeading = 'feature' | 'rule' | 'background' | 'scenario' | 'outline' | 'examples';

/** `star` is `*`, which takes the role of the step before it, as `and` and `but` do. */
export type GherkinStep = 'given' | 'when' | 'then' | 'and' | 'but' | 'star';

export type GherkinLine =
  | { readonly kind: 'heading'; readonly heading: GherkinHeading; readonly keyword: string; readonly title: string }
  | {
      readonly kind: 'step';
      readonly step: GherkinStep;
      readonly keyword: string;
      readonly text: string;
      /** Where the text starts and ends on its line, 0-based. */
      readonly textStart: number;
      readonly textEnd: number;
    }
  | { readonly kind: 'other' };

const STEPS_FOLLOW: ReadonlySet<GherkinHeading> = new Set(['background', 'scenario', 'outline']);
const DOC_STRING_DELIMITERS = ['"""', '```'];
/** What may stand between a step and its doc string: its table, a comment, a blank line. */
const STEP_ATTACHED = /^\s*(\||#|$)/;
const LANGUAGE = /^\s*#\s*language\s*:\s*([\w-]+)\s*$/;
const STAR = '* ';
const HEADINGS: readonly (readonly [GherkinHeading, keyof Dialect])[] = [
  ['feature', 'feature'],
  ['rule', 'rule'],
  ['background', 'background'],
  ['outline', 'scenarioOutline'],
  ['scenario', 'scenario'],
  ['examples', 'examples'],
];
const STEPS: readonly (readonly [Exclude<GherkinStep, 'star'>, keyof Dialect])[] = [
  ['given', 'given'],
  ['when', 'when'],
  ['then', 'then'],
  ['and', 'and'],
  ['but', 'but'],
];

/**
 * The lines of a feature, read one by one in the language its `# language:` line declares, with the keywords of
 * Cucumber's own dialects: a line half written reads as nothing, and the rest of the feature still reads. As Cucumber
 * reads them, a step only under a scenario or a Background, where the description of a feature, a rule or examples
 * reads none, and nothing inside a doc string. A doc string opens only right after its step, as Cucumber's does: a
 * delimiter written in a description quotes nothing, and one not closed yet, being typed, hides nothing after it.
 */
export function readGherkinLines(text: string): GherkinLine[] {
  const dialect = dialectOf(text);
  const headings = headingKeywords(dialect);
  const steps = stepKeywords(dialect);
  const lines = text.split('\n').map((written) => written.replace(/\r$/, ''));
  let underSteps = false;
  let afterStep = false;
  let openDelimiter: string | undefined;
  return lines.map((line, index): GherkinLine => {
    if (openDelimiter !== undefined) {
      if (line.trimStart().startsWith(openDelimiter)) openDelimiter = undefined;
      return { kind: 'other' };
    }
    const heading = headingOf(line, headings);
    if (heading !== undefined) {
      underSteps = heading.kind === 'heading' && STEPS_FOLLOW.has(heading.heading);
      afterStep = false;
      return heading;
    }
    if (afterStep) openDelimiter = closedDelimiterAt(lines, index);
    if (openDelimiter !== undefined) {
      afterStep = false;
      return { kind: 'other' };
    }
    const step = underSteps ? stepOf(line, steps) : undefined;
    afterStep = step !== undefined || (afterStep && STEP_ATTACHED.test(line));
    return step ?? { kind: 'other' };
  });
}

/** The delimiter of the doc string this line opens, provided a line after it closes it. */
function closedDelimiterAt(lines: readonly string[], index: number): string | undefined {
  const delimiter = DOC_STRING_DELIMITERS.find((candidate) => lines[index]!.trimStart().startsWith(candidate));
  if (delimiter === undefined) return undefined;
  return lines.slice(index + 1).some((line) => line.trimStart().startsWith(delimiter)) ? delimiter : undefined;
}

/**
 * The keyword a step of this kind is written with in the feature's language: its shortest whole word, `*` aside. Not the
 * first its dialect lists: French lists "Et que " before "Et ", and "Lorsqu'" would glue itself to the step's text.
 */
export function writtenKeyword(text: string, step: Exclude<GherkinStep, 'star'>): string {
  const words = (dialectOf(text)[step] as readonly string[]).filter((keyword) => keyword !== STAR && keyword.endsWith(' '));
  return ([...words].sort((left, right) => left.length - right.length)[0] ?? STAR).trim();
}

function dialectOf(text: string): Dialect {
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    const declared = LANGUAGE.exec(line)?.[1];
    if (declared !== undefined) return dialects[declared] ?? (dialects['en'] as Dialect);
    // The language is declared before the feature, among its first comments, or not at all.
    if (!line.trimStart().startsWith('#')) break;
  }
  return dialects['en'] as Dialect;
}

function headingKeywords(dialect: Dialect): (readonly [GherkinHeading, string])[] {
  return longestFirst(HEADINGS.flatMap(([heading, field]) => (dialect[field] as readonly string[]).map((keyword) => [heading, keyword] as const)));
}

function stepKeywords(dialect: Dialect): (readonly [GherkinStep, string])[] {
  return longestFirst(
    STEPS.flatMap(([step, field]) => (dialect[field] as readonly string[]).map((keyword) => [keyword === STAR ? 'star' : step, keyword] as const)),
  );
}

// "Scenario Outline" before "Scenario", a keyword before the shorter one it starts with: the longest a line starts with.
function longestFirst<Kind>(keywords: (readonly [Kind, string])[]): (readonly [Kind, string])[] {
  return [...keywords].sort((left, right) => right[1].length - left[1].length);
}

function headingOf(line: string, headings: readonly (readonly [GherkinHeading, string])[]): GherkinLine | undefined {
  const content = line.trimStart();
  for (const [heading, keyword] of headings) {
    if (!content.startsWith(keyword)) continue;
    const rest = content.slice(keyword.length).trimStart();
    if (rest.startsWith(':')) return { kind: 'heading', heading, keyword, title: rest.slice(1).trim() };
  }
  return undefined;
}

function stepOf(line: string, steps: readonly (readonly [GherkinStep, string])[]): GherkinLine | undefined {
  const indent = line.length - line.trimStart().length;
  const content = line.slice(indent);
  const found = steps.find(([, keyword]) => content.startsWith(keyword));
  if (found === undefined) return undefined;
  const [step, keyword] = found;
  const afterKeyword = content.slice(keyword.length);
  const text = afterKeyword.trim();
  const textStart = indent + keyword.length + (afterKeyword.length - afterKeyword.trimStart().length);
  return { kind: 'step', step, keyword: keyword.trim(), text, textStart, textEnd: textStart + text.length };
}
