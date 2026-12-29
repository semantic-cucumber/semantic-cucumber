import type { Adapters } from '@semantic-cucumber/system/adapters';
import { callArguments } from './source-text';
import { COMPONENT_SPELLING, factoryNameOf, LOCATOR_SPELLING, writtenAsComponent, writtenAsLocator } from '../../vocabulary/page-spelling';

/** The one string an argument of a locator denotes, or undefined when it cannot be read without running. */
export type ReadString = (expression: string) => string | undefined;

// Without its file, only a literal is read: a name could be anything, a template's holes too.
export const literalOnly: ReadString = (expression) => {
  const quoted = /^(['"`])((?:(?!\1)[^\\]|\\.)*)\1$/su.exec(expression.trim());
  if (quoted === null || (quoted[1] === '`' && quoted[2]!.includes('${'))) return undefined;
  return quoted[2]!.replace(/\\(.)/gu, '$1');
};


/** The texts of a call's arguments, split at their top-level commas. */
export function argumentsOf(call: string): string[] {
  const found: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < call.length; i += 1) {
    const char = call[i];
    if (quote !== null) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') quote = char;
    else if (char === '(' || char === '{' || char === '[') depth += 1;
    else if (char === ')' || char === '}' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      found.push(call.slice(start, i).trim());
      start = i + 1;
    }
  }
  const last = call.slice(start).trim();
  return last === '' ? found : [...found, last];
}

const WRITTEN_LOCATOR = new RegExp(String.raw`^(${LOCATOR_SPELLING}(?:role|testId|label|text|css)|${COMPONENT_SPELLING}(?:button|link))\s*\(`, 'u');

const SIMPLE_KINDS = ['testId', 'label', 'text', 'css'] as const;

/**
 * A locator — `UI.by.x(…)`, `UI.components.button(…)` or `UI.components.link(…)` — as the data the driver acts with, each of its values read
 * by `read`. A value computed at run time (a variable that is no constant, a template's holes) cannot be read without
 * running: undefined, never a guess.
 */
export function readLocator(text: string, read: ReadString = literalOnly): Adapters.SerializedLocator | undefined {
  const trimmed = text.trim();
  const factory = WRITTEN_LOCATOR.exec(trimmed);
  if (factory === null) return undefined;
  const open = factory[0].length - 1;
  const call = callArguments(trimmed, open);
  if (call === undefined || open + call.length + 2 !== trimmed.length) return undefined;
  const [first, second, ...rest] = argumentsOf(call);
  if (first === undefined || rest.length > 0) return undefined;
  const kind = factoryNameOf(factory[1]!);
  if (writtenAsComponent(factory[1]!)) {
    // Its options (a description, a reading) change what it reads, never where it is.
    if (second !== undefined && !second.startsWith('{')) return undefined;
    if (writtenAsLocator(first)) return readLocator(first, read);
    const name = read(first);
    return name === undefined ? undefined : { kind: 'role', role: kind, name };
  }
  if (kind === 'role') return roleLocator(first, second, read);
  if (kind === 'label') return labelLocator(first, second, read);
  const value = second === undefined ? read(first) : undefined;
  return value === undefined ? undefined : { kind: SIMPLE_KINDS.find((simple) => simple === kind)!, value };
}

function roleLocator(roleArgument: string, nameArgument: string | undefined, read: ReadString): Adapters.SerializedLocator | undefined {
  const role = read(roleArgument);
  if (role === undefined) return undefined;
  if (nameArgument === undefined) return { kind: 'role', role };
  if (!nameArgument.startsWith('{')) {
    const name = read(nameArgument);
    return name === undefined ? undefined : { kind: 'role', role, name };
  }
  const fields = optionsOf(nameArgument, ['name', 'exact']);
  const name = fields?.name === undefined ? undefined : read(fields.name);
  if (fields === undefined || name === undefined || !isBooleanWritten(fields.exact)) return undefined;
  return { kind: 'role', role, name, ...(fields.exact === 'false' ? { exact: false } : {}) };
}

function labelLocator(valueArgument: string, optionsArgument: string | undefined, read: ReadString): Adapters.SerializedLocator | undefined {
  const value = read(valueArgument);
  const fields = optionsArgument === undefined ? {} : optionsOf(optionsArgument, ['exact']);
  if (value === undefined || fields === undefined || !isBooleanWritten(fields.exact)) return undefined;
  return { kind: 'label', value, ...(fields.exact === 'true' ? { exact: true } : {}) };
}

function isBooleanWritten(written: string | undefined): boolean {
  return written === undefined || written === 'true' || written === 'false';
}

// The options a factory takes, `{ name, exact }` for UI.by.role: any other key is no locator the analysis knows.
function optionsOf(object: string, keys: readonly string[]): Readonly<Record<string, string>> | undefined {
  if (!object.startsWith('{')) return undefined;
  const fields: Record<string, string> = {};
  for (const entry of argumentsOf(object.slice(1, -1))) {
    const field = /^(\w+)\s*:\s*([\s\S]+)$/u.exec(entry);
    if (field === null || !keys.includes(field[1]!)) return undefined;
    fields[field[1]!] = field[2]!.trim();
  }
  return fields;
}
