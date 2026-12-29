import { expectedRuleHeldBy, isExpectedRule, type ExpectedRuleWords } from '../core/expected-rule';
import { alternativesOf, expressionsHeldBy, readAlike } from './body-match';
import { wireMockExpressionOf } from './wiremock-expression';

const BODY_FILTER_KEYS: readonly string[] = ['equals', 'matches'];

// A key that is not read leaves the mock without a filter: it answers every body, and the scenario stays green.
export function refuseUnreadFilterKeys(operationName: string, filter: object): void {
  const unread = Object.keys(filter).filter((key) => !BODY_FILTER_KEYS.includes(key));
  if (unread.length === 0) return;
  const renamed = unread.includes('contains') ? 'contains is now written matches. ' : '';
  throw new Error(
    `The mock of ${operationName} filters its body with ${unread.join(', ')}, which the library does not read. ${renamed}` +
      'A body filter has two keys, equals for the whole body and matches for some of its fields. A field of the body goes under one of them.',
  );
}

export function refuseMatchesFilter(operationName: string, ...json: readonly Record<string, unknown>[]): void {
  for (const motif of json) {
    for (const [field, value] of Object.entries(motif)) refuseFilterValue(operationName, field, value);
  }
}

export function refuseEqualsFilter(operationName: string, json: Record<string, unknown>): void {
  for (const [field, value] of Object.entries(json)) {
    if (expressionsHeldBy(value).length > 0) {
      throw new Error(`The mock of ${operationName} compares its body whole with equals, and gives an expression for ${field}. Use matches, which compares a text with an expression.`);
    }
    const rule = expectedRuleHeldBy(value);
    if (rule?.mockAlternatives !== undefined) {
      throw new Error(`The mock of ${operationName} compares its body whole with equals, and gives ${rule.written} for ${field}. Use matches, where one of several values is accepted.`);
    }
    if (rule !== undefined) throw ruleRefusal(operationName, rule);
  }
}

function refuseFilterValue(operationName: string, field: string, value: unknown): void {
  if (value === undefined) {
    throw new Error(`The mock of ${operationName} filters its body on ${field} without a value. Such a filter would match every body in the check and none in WireMock. Give ${field} a value, or leave it out.`);
  }
  const nestedRule = isExpectedRule(value) ? undefined : expectedRuleHeldBy(value);
  if (nestedRule !== undefined && nestedRule.mockAlternatives === undefined) throw ruleRefusal(operationName, nestedRule);
  if (isExpectedRule(value)) refuseRule(operationName, field, value);
  else if (Array.isArray(value)) refuseArrayReadDifferently(operationName, field, value);
  else if (value instanceof RegExp) refuseExpressionReadDifferently(operationName, value);
  else if (typeof value === 'object' && value !== null) {
    throw new Error(
      `The mock of ${operationName} filters its body on the object given for ${field}, which a mock compares as it is written, its arrays in order. ` +
        `Write its fields at the top level of the filter, where they are looked for at any depth of the body.`,
    );
  }
}

function refuseRule(operationName: string, field: string, value: unknown): void {
  const rule = expectedRuleHeldBy(value)!;
  const alternatives = alternativesOf(value);
  if (alternatives === undefined) throw ruleRefusal(operationName, rule);
  if (alternatives.every(isMockableScalar)) return;
  throw new Error(`The mock of ${operationName} filters its body on ${rule.written} for ${field}, which a mock matches only among texts, finite numbers and booleans.`);
}

// WireMock compares a body as written: a rule of a Then would hold for its very text, or never.
function ruleRefusal(operationName: string, rule: ExpectedRuleWords): Error {
  return new Error(
    `The mock of ${operationName} filters its body on ${rule.written}, ${rule.nature}. A mock compares a body as it is written, ${rule.mockLimit}. Filter on another field, and verify ${rule.verifiedInThen} in a Then.`,
  );
}

// WireMock matches an array by its size and by what it contains: that says "the whole array" for distinct values only.
function refuseArrayReadDifferently(operationName: string, field: string, values: readonly unknown[]): void {
  if (values.some((value) => alternativesOf(value) !== undefined)) {
    throw new Error(`The mock of ${operationName} filters its body on a ValueIs.oneOf within the array given for ${field}. One of several values is accepted only as the value of a field of the filter.`);
  }
  const distinct = values.every((value, index) => values.findIndex((other) => readAlike(other, value)) === index);
  if (values.every(isMockableScalar) && distinct) return;
  throw new Error(
    `The mock of ${operationName} filters its body on the array given for ${field}, which a mock matches whole only when it holds distinct texts, numbers or booleans. ` +
      `For one of several values, write ValueIs.oneOf(…).`,
  );
}

// WireMock would read it otherwise than JavaScript: the mock and its check would part.
function refuseExpressionReadDifferently(operationName: string, expression: RegExp): void {
  const written = wireMockExpressionOf(expression);
  if ('refusal' in written) throw new Error(`The mock of ${operationName} filters its body on ${String(expression)}, and ${written.refusal}.`);
}

function isMockableScalar(value: unknown): boolean {
  return typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
}
