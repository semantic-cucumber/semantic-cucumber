import type { ObservedItem } from '@semantic-cucumber/cucumber/lsp-protocol';

const STEP = /^(\s*)(Given|When|Then|And|But|\*)\s/;
const THEN = /^\s*Then\s/;
const GIVEN = /^\s*Given\s/;
const WHEN = /^\s*When\s/;

export interface StepInsertion {
  readonly text: string;
  readonly line: number;
  readonly selection: { readonly start: number; readonly end: number };
}

export function draftThenPhrase(item: ObservedItem): string {
  const subject = item.title.split(' · ')[0] ?? item.title;
  switch (item.verb) {
    case 'createdIn':
      return `a ${subject} is created`;
    case 'updatedIn':
      return `the ${subject} is updated`;
    case 'removedFrom':
      return `the ${subject} is removed`;
    case 'changedIn':
      return `the ${subject} changes`;
    case 'requested':
      return `${callOf(item)} is requested`;
    case 'sent':
      return `a message is sent on ${item.title}`;
    default:
      return item.title;
  }
}

export function draftGivenPhrase(item: ObservedItem): string {
  const subject = item.title.split(' · ')[0] ?? item.title;
  switch (item.family) {
    case 'api':
      return `${callOf(item)} answers`;
    case 'db':
      return `a ${subject} exists`;
    case 'messages':
      return `a message is on ${item.title}`;
  }
}

function callOf(item: ObservedItem): string {
  const [method = '', target = ''] = item.title.split(' ');
  const path = item.route?.proposed ?? target.slice(Math.max(0, target.indexOf('/')));
  return `${method} ${path}`;
}

export function insertThen(scenario: string, phrase: string): StepInsertion {
  const lines = scenario.replace(/\s+$/, '').split('\n');
  return insertedAt(lines, lines.length, (line) => THEN.test(line), 'Then', phrase);
}

export function insertGiven(scenario: string, phrase: string): StepInsertion {
  const lines = scenario.replace(/\s+$/, '').split('\n');
  const when = lines.findIndex((line) => WHEN.test(line));
  return insertedAt(lines, when === -1 ? lines.length : when, (line) => GIVEN.test(line), 'Given', phrase);
}

function insertedAt(lines: readonly string[], at: number, opens: (line: string) => boolean, keyword: 'Given' | 'Then', phrase: string): StepInsertion {
  const above = lines.slice(0, at);
  const steps = lines.filter((line) => STEP.test(line));
  const indent = STEP.exec(lines[at] ?? steps.at(-1) ?? '')?.[1] ?? '    ';
  const written = `${indent}${above.some(opens) ? 'And' : keyword} ${phrase}`;
  const before = [...above, written].join('\n');
  const text = [...above, written, ...lines.slice(at)].join('\n');
  return { text, line: at, selection: { start: before.length - phrase.length, end: before.length } };
}

export interface PlacedStep {
  readonly line: number;
  readonly phrase: string;
}

export function withoutAddedStep(scenario: string, added: PlacedStep): string | undefined {
  const lines = scenario.split('\n');
  const step = STEP.exec(lines[added.line] ?? '');
  if (step === null || lines[added.line]!.slice(step[0].length) !== added.phrase) return undefined;
  const keyword = step[2]!;
  const following = lines[added.line + 1];
  const remaining = lines.filter((_, index) => index !== added.line);
  if (keyword !== 'And' && following !== undefined && /^\s*And\s/.test(following)) remaining[added.line] = following.replace('And', keyword);
  return remaining.join('\n');
}
