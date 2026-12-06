import { describe, expect, it } from 'vitest';
import { compileErrorsApart } from './path-checks';

const PERFORMS = "  ({ actor }) => actor.performs(placeOrder.by('byForm'), {}),";
const cursorOn = (text: string, file = 'ordering.steps.ts', line = 12) => ({ file, line, text });

describe('the compile errors of a path, the input the assistant leaves to write set apart', () => {
  it('sets apart the keys still missing from the input, on the line where the cursor of the author is left', () => {
    const errors = [
      "ordering.steps.ts:12: Argument of type '[{}]' is not assignable to parameter of type '[input: { sku: string; }]'.   Property 'sku' is missing in type '{}' but required in type '{ sku: string; }'.",
      "ordering.steps.ts:12: Argument of type '[{}]' is not assignable to parameter of type '[input: { sku: string; quantity: number; }]'.   Type '{}' is missing the following properties from type '{ sku: string; quantity: number; }': sku, quantity",
    ];

    expect(compileErrorsApart(errors, cursorOn(PERFORMS))).toEqual({ compileErrors: [], leftToWrite: errors });
  });

  it('keeps as a defect a name the assistant passed that nothing binds: it writes no value of its own', () => {
    const errors = ["ordering.steps.ts:12: Cannot find name 'sku'."];

    expect(compileErrorsApart(errors, cursorOn("  ({ actor }) => actor.performs(placeOrder.by('byForm'), { sku }),"))).toEqual({ compileErrors: errors, leftToWrite: [] });
  });

  it('sets apart an argument the assistant did not write: the use case of a When still to choose, the payload of an event', () => {
    const errors = ['ordering.steps.ts:12: Expected at least 1 arguments, but got 0.', 'ordering.steps.ts:12: Expected 2 arguments, but got 1.', 'ordering.steps.ts:12: Expected 1-2 arguments, but got 0.'];

    expect(compileErrorsApart(errors, cursorOn('  ({ actor }) => actor.performs(),'))).toEqual({ compileErrors: [], leftToWrite: errors });
  });

  it('keeps as a defect an argument too many: nothing is left to write, the assistant passed one more than taken', () => {
    const errors = ['ordering.steps.ts:12: Expected 1 arguments, but got 2.'];

    expect(compileErrorsApart(errors, cursorOn(PERFORMS))).toEqual({ compileErrors: errors, leftToWrite: [] });
  });

  it('keeps as a defect any other error on that line: the whole callback of a When stands on it', () => {
    const errors = [
      "ordering.steps.ts:12: Cannot find name 'customer'.",
      "ordering.steps.ts:12: Argument of type 'UseCase<{ sku: string; }, void>' is not assignable to parameter of type 'UseCase<void, void>'.",
      "ordering.steps.ts:12: 'payment' is of type 'unknown'.",
    ];

    expect(compileErrorsApart(errors, cursorOn(PERFORMS))).toEqual({ compileErrors: errors, leftToWrite: [] });
  });

  it('keeps as a defect an error on another line, or in another file than the one the cursor is left in', () => {
    const elsewhere = [
      "ordering.steps.ts:30: Argument of type '[{}]' is not assignable to parameter of type '[input: { sku: string; }]'.   Property 'sku' is missing in type '{}' but required in type '{ sku: string; }'.",
      "stock.steps.ts:12: Argument of type '[{}]' is not assignable to parameter of type '[input: { sku: string; }]'.   Property 'sku' is missing in type '{}' but required in type '{ sku: string; }'.",
    ];

    expect(compileErrorsApart(elsewhere, cursorOn(PERFORMS))).toEqual({ compileErrors: elsewhere, leftToWrite: [] });
  });

  it('keeps every error as a defect when the assistant leaves no cursor', () => {
    const errors = ["ordering.steps.ts:12: Argument of type '[{}]' is not assignable to parameter of type '[input: { sku: string; }]'.   Property 'sku' is missing in type '{}' but required in type '{ sku: string; }'."];

    expect(compileErrorsApart(errors, undefined)).toEqual({ compileErrors: errors, leftToWrite: [] });
  });
});
