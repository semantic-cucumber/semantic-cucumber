import { describe, expect, it } from 'vitest';
import type { StepDeclaration } from '../../../src/analysis/declarations/step-declarations';
import { placeholderProblems } from '../../../src/analysis/checks/unknown-placeholders';

function declared(pattern: string, operation: StepDeclaration['operation'] = 'ActorPerforms', line = 1): StepDeclaration {
  return { pattern, source: pattern, role: 'action', operation, file: 'steps/order.steps.ts', line };
}

describe('placeholderProblems', () => {
  it('lists, without running anything, the slots no type covers, with their location', () => {
    const { unknown } = placeholderProblems(
      [declared('{customer} opens warehouse {warehouseId}', 'ActorPerforms', 42), declared('{customer} waits {delay:int}')],
      [],
      ['customer'],
    );

    expect(unknown.map(({ slot, operation, location }) => [slot.written, operation, location])).toEqual([
      ['{warehouseId}', 'When.ActorPerforms', 'steps/order.steps.ts:42'],
    ]);
  });

  it('names the operation as the author wrote it, whatever its own name', () => {
    const { unknown } = placeholderProblems([{ ...declared('the {custmer} has an address', 'State'), role: 'context' }], [], []);

    expect(unknown.map(({ operation }) => operation)).toEqual(['Given.Fact']);
  });

  it('knows the Cucumber, library and suite types and the actors', () => {
    const { unknown } = placeholderProblems(
      [declared('{who:actor} gives {n:int} {sku} as {label:text} to {member}'), declared('the request was opened {openedAt:instant}'), declared('an address kept for {keptFor:duration}'), declared('{hash:resource} is on order {order:scope}')],
      [{ name: 'sku', regexp: '[a-z-]+' }],
      ['member'],
    );

    expect(unknown).toEqual([]);
  });

  it('leaves bare Cucumber steps to Cucumber', () => {
    const plain: StepDeclaration = { pattern: 'a {warehouseId} step', source: 'a {warehouseId} step', role: 'action', file: 's.ts', line: 1 };

    expect(placeholderProblems([plain], [], []).unknown).toEqual([]);
  });

  it('reports a sentence the grammar refuses, with its location', () => {
    expect(placeholderProblems([declared('{int} of {int}')], [], []).malformed[0]).toMatch(/two placeholders are named "int"[\s\S]*steps\/order.steps.ts:1/);
  });

  it('suggests the nearby type for a typo', () => {
    expect(placeholderProblems([], [], ['customer']).known).toContainEqual({ name: 'customer', origin: 'declared in initSemantics' });
  });
});
