import { instantHeldBy } from '../core/instant';

/** Values a request body must carry together; an array value means "one of them". */
export type BodyMotif = Readonly<Record<string, unknown>>;

/**
 * At least one object of the body, at any depth, carries every value of the motif. The one rule of
 * `contains`, for the stub WireMock serves and for the request the library checks: two rules
 * let a stub answer a call its assertion then refuses.
 */
export function bodyContains(body: unknown, motif: BodyMotif): boolean {
  return objectsOf(body).some((object) => carriesAll(object, motif));
}

/**
 * The same rule as a WireMock JSONPath: one filter for the whole motif, so that its values are carried
 * by the same object — one filter per key accepted them spread over two.
 */
export function containsJsonPath(motif: BodyMotif): string {
  const conditions = Object.entries(motif).map(([key, value]) =>
    Array.isArray(value) ? `(${value.map((one) => equality(key, one)).join(' || ')})` : equality(key, value),
  );
  return `$..[?(${conditions.join(' && ')})]`;
}

function equality(key: string, value: unknown): string {
  return `@[${JSON.stringify(key)}] == ${JSON.stringify(value)}`;
}

function objectsOf(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(objectsOf);
  if (typeof value !== 'object' || value === null) return [];
  const object = value as Record<string, unknown>;
  return [object, ...Object.values(object).flatMap(objectsOf)];
}

function carriesAll(object: Record<string, unknown>, motif: BodyMotif): boolean {
  return Object.entries(motif).every(([key, value]) =>
    Array.isArray(value) ? value.some((one) => sameValue(object[key], one)) : sameValue(object[key], value),
  );
}

// WireMock's JSONPath holds a number equal to its exact text (1 and "1", never "01"): the check follows it,
// since a stub cannot be made stricter — its filters know no type.
function sameValue(carried: unknown, expected: unknown): boolean {
  if (carried === expected) return true;
  if (typeof carried === 'number' && typeof expected === 'string') return String(carried) === expected;
  if (typeof carried === 'string' && typeof expected === 'number') return carried === String(expected);
  return false;
}

// WireMock compares a body as written: an instant there would hold for its very millisecond, and a bound never.
export function refuseInstantFilter(operationName: string, ...json: readonly Record<string, unknown>[]): void {
  const instant = json.map(instantHeldBy).find((found) => found !== undefined);
  if (instant === undefined) return;
  throw new Error(
    `The mock of ${operationName} filters its body on ${instant.written}, an instant of the scenario. A mock compares a body as it is written, never within a second. Filter on another field, and verify the date in a Then.`,
  );
}
