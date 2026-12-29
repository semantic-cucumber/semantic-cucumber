import { closestAmong } from '../closest-word';
import type { JsonSchema, JsonType } from './json-schema';

// Two edits turn a word this short into any other: `host` would be taken for `root`.
const SHORT_KEY = 4;

type KeyPath = readonly string[];

export type SchemaViolation =
  | { readonly kind: 'unknownKey'; readonly path: KeyPath; readonly closest?: string; readonly accepted: readonly string[] }
  | { readonly kind: 'missingKey'; readonly path: KeyPath }
  | { readonly kind: 'unlistedValue'; readonly path: KeyPath; readonly listed: readonly string[]; readonly found: string }
  | { readonly kind: 'wrongType'; readonly path: KeyPath; readonly expected: readonly JsonType[]; readonly found: JsonType | 'null' };

export type UnknownKey = Extract<SchemaViolation, { kind: 'unknownKey' }>;
export type MistypedValue = Extract<SchemaViolation, { kind: 'wrongType' | 'unlistedValue' }>;

export function mistypedIn(value: unknown, schema: JsonSchema): MistypedValue[] {
  return schemaViolations(value, schema).filter((violation) => violation.kind === 'wrongType' || violation.kind === 'unlistedValue');
}

export function unknownIn(value: unknown, schema: JsonSchema): UnknownKey[] {
  return schemaViolations(value, schema).filter((violation) => violation.kind === 'unknownKey');
}

export function schemaViolations(value: unknown, schema: JsonSchema, path: KeyPath = []): SchemaViolation[] {
  const expected = typeof schema.type === 'string' ? [schema.type] : schema.type;
  const found = typeOf(value);
  if (found === 'null' || !expected.includes(found)) return [{ kind: 'wrongType', path, expected, found }];
  if (typeof value === 'string') return unlistedValue(value, schema, path);
  if (Array.isArray(value)) return itemViolations(value, schema, path);
  return isObject(value) ? [...missingKeys(value, schema, path), ...keyViolations(value, schema, path)] : [];
}

function typeOf(value: unknown): JsonType | 'null' {
  if (value === null || value === undefined) return 'null';
  return Array.isArray(value) ? 'array' : (typeof value as JsonType);
}

function unlistedValue(found: string, { enum: listed }: JsonSchema, path: KeyPath): SchemaViolation[] {
  return listed === undefined || listed.includes(found) ? [] : [{ kind: 'unlistedValue', path, listed, found }];
}

function itemViolations(items: readonly unknown[], { items: schema }: JsonSchema, path: KeyPath): SchemaViolation[] {
  return schema === undefined ? [] : items.flatMap((item, index) => schemaViolations(item, schema, [...path, String(index)]));
}

function missingKeys(value: Readonly<Record<string, unknown>>, { required = [] }: JsonSchema, path: KeyPath): SchemaViolation[] {
  return required.filter((key) => value[key] === undefined).map((key) => ({ kind: 'missingKey', path: [...path, key] }));
}

function keyViolations(value: Readonly<Record<string, unknown>>, schema: JsonSchema, path: KeyPath): SchemaViolation[] {
  const { properties = {}, additionalProperties } = schema;
  return Object.entries(value).flatMap(([key, held]) => {
    if (held === undefined) return [];
    const at = [...path, key];
    if (Object.hasOwn(properties, key)) return schemaViolations(held, properties[key]!, at);
    if (additionalProperties === undefined) return [];
    return additionalProperties === false ? [unknownKey(key, at, Object.keys(properties))] : schemaViolations(held, additionalProperties, at);
  });
}

function unknownKey(key: string, path: KeyPath, accepted: readonly string[]): SchemaViolation {
  const closest = closestAmong(key, accepted, key.length <= SHORT_KEY ? 1 : undefined);
  return { kind: 'unknownKey', path, ...(closest !== undefined ? { closest } : {}), accepted };
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}
