import type { MessageKey, Translator } from '../../../i18n';
import type { ObservedFamily, ObservedField, ObservedItem } from '../protocol';
import type { StepPhase, Touch } from '../../../model/facts/run/observed-run';
import { capitalizeFirst } from '../../../support/text/capitalize-first';

const QUOTED = /"([^"]*)"/g;
const NUMBER = /(?<![\w.-])\d+(?:\.\d+)?(?![\w.-])/g;

/** The values a step writes, which an observed value may come from: its quoted values, then its numbers. */
export function stepWords(text: string): string[] {
  const quoted = [...text.matchAll(QUOTED)].map((match) => match[1] ?? '');
  const numbers = text.replace(QUOTED, ' ').match(NUMBER) ?? [];
  return [...quoted, ...numbers];
}

/**
 * What writing the phrase of a touch asks: its verb read from the change, its system or one to name, its
 * values tied to the words of the step, and for a call the route and the operation proposed.
 */
export function observedItem(touch: Touch, id: string, phase: StepPhase, words: readonly string[], translate: Translator): ObservedItem {
  const fields = fieldsOf(touch, phase).map((field) => tiedToWords(field, words));
  const system = touch.systemKey === undefined ? undefined : { key: touch.systemKey, ...('part' in touch && touch.part !== undefined ? { part: touch.part } : {}) };
  const declaredOperation = system?.part !== undefined;
  const route = touch.kind === 'mock' || touch.kind === 'call' ? (declaredOperation ? undefined : proposedRoute(observedPathOf(touch), words, fields)) : undefined;
  const operation = (touch.kind === 'mock' || touch.kind === 'call') && !declaredOperation ? proposedOperation(touch, words) : undefined;
  return {
    id,
    family: familyOf(touch),
    title: titleOf(touch, translate),
    verb: verbOf(touch, phase),
    ...(system === undefined ? {} : { system }),
    fields,
    ...(route === undefined ? {} : { route }),
    ...(operation === undefined ? {} : { operation }),
    decisions: system === undefined ? 1 : 0,
    proposals: fields.filter((field) => field.word !== undefined).length + (route === undefined ? 0 : 1) + (operation === undefined ? 0 : 1),
  };
}

function familyOf(touch: Touch): ObservedFamily {
  if (touch.kind === 'mock' || touch.kind === 'call') return 'api';
  if (touch.kind === 'message') return 'messages';
  return 'db';
}

function titleOf(touch: Touch, translate: Translator): string {
  switch (touch.kind) {
    case 'row':
      return `${touch.table} · ${translate(`editor.observed.row.${touch.change}` as MessageKey)}`;
    case 'rows':
      return `${touch.table} · ${translate('editor.observed.rows', { count: touch.countChange })}`;
    case 'unlisted':
      return `${touch.table} · ${translate('editor.observed.unlisted', { count: touch.count })}`;
    case 'mock':
      return `${touch.method} ${touch.path?.value ?? ''}`;
    case 'call':
      return `${touch.method} ${touch.host ?? ''}${touch.path}`;
    case 'message':
      return touch.topic;
  }
}

const CHANGE_VERBS = { created: 'createdIn', updated: 'updatedIn', removed: 'removedFrom' } as const;

function verbOf(touch: Touch, phase: StepPhase): string {
  switch (touch.kind) {
    case 'row':
      return phase === 'given' ? 'applyIn' : CHANGE_VERBS[touch.change];
    case 'rows':
    case 'unlisted':
      return phase === 'given' ? 'applyIn' : 'changedIn';
    case 'mock':
      return 'answers';
    case 'call':
      return phase === 'given' ? 'answers' : 'requested';
    case 'message':
      return 'sent';
  }
}

/** A call a Given sets up is read by the answer it gets; one a Then checks, by what it sends. */
function fieldsOf(touch: Touch, phase: StepPhase): { name: string; value: string }[] {
  switch (touch.kind) {
    case 'row':
      return flattened(touch.after ?? touch.before ?? {});
    case 'mock':
      return touch.response.body === undefined ? [] : flattened(touch.response.body);
    case 'call': {
      const read = phase === 'given' ? touch.response?.body : touch.body;
      return read === undefined ? [] : flattened(read);
    }
    case 'message':
      return flattened(touch.value);
    default:
      return [];
  }
}

/** Each value of an object, by its path: a list of one item reads as that item. */
function flattened(value: unknown, prefix = ''): { name: string; value: string }[] {
  if (Array.isArray(value)) {
    if (value.length === 1) return flattened(value[0], prefix);
    return value.flatMap((item, index) => flattened(item, prefix === '' ? String(index) : `${prefix}.${index}`));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => flattened(inner, prefix === '' ? key : `${prefix}.${key}`));
  }
  return [{ name: prefix === '' ? 'value' : prefix, value: String(value) }];
}

function tiedToWords(field: { name: string; value: string }, words: readonly string[]): ObservedField {
  const word = words.find((candidate) => candidate === field.value);
  return word === undefined ? { ...field, checked: false } : { ...field, word, checked: true };
}

function observedPathOf(touch: Extract<Touch, { kind: 'mock' | 'call' }>): string | undefined {
  if (touch.kind === 'call') return touch.path;
  return touch.path !== undefined && (touch.path.kind === 'url' || touch.path.kind === 'urlPath') ? touch.path.value.split('?')[0] : undefined;
}

/** A segment the step wrote becomes a parameter, named after the field that holds the value, else after the segment before it. */
function proposedRoute(observed: string | undefined, words: readonly string[], fields: readonly ObservedField[]): ObservedItem['route'] {
  if (observed === undefined) return undefined;
  const segments = observed.split('/');
  const proposed = segments
    .map((segment, index) => (segment !== '' && words.includes(segment) ? `:${parameterNameOf(segment, segments[index - 1], fields)}` : segment))
    .join('/');
  return proposed === observed ? undefined : { observed, proposed };
}

function parameterNameOf(value: string, before: string | undefined, fields: readonly ObservedField[]): string {
  const holding = fields.find((field) => field.value === value);
  if (holding !== undefined) return camelCase(holding.name.slice(holding.name.lastIndexOf('.') + 1));
  return before === undefined || before === '' ? 'id' : `${camelCase(singular(before))}Id`;
}

const METHOD_VERBS: Readonly<Record<string, string>> = { GET: 'get', POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete' };

/** After the mock's own name, the values of the step taken out; else after the method and the last segment of the route. */
function proposedOperation(touch: Extract<Touch, { kind: 'mock' | 'call' }>, words: readonly string[]): string | undefined {
  if (touch.kind === 'mock' && touch.name !== undefined) {
    const named = camelCase(words.reduce((name, word) => (word === '' ? name : name.split(word).join('')), touch.name).replace(/^[-_\s]+|[-_\s]+$/g, ''));
    if (named !== '') return named;
  }
  const path = observedPathOf(touch) ?? '';
  const last = path.split('/').filter((segment) => segment !== '' && !words.includes(segment)).at(-1);
  if (last === undefined) return undefined;
  const verb = METHOD_VERBS[touch.method.toUpperCase()] ?? touch.method.toLowerCase();
  const subject = camelCase(last);
  return `${verb}${capitalizeFirst(subject)}`;
}

function camelCase(text: string): string {
  const joined = text.replace(/[-_\s]+([a-zA-Z0-9])/g, (_, letter: string) => letter.toUpperCase());
  return `${joined.charAt(0).toLowerCase()}${joined.slice(1)}`;
}

function singular(word: string): string {
  return word.endsWith('s') ? word.slice(0, -1) : word;
}
