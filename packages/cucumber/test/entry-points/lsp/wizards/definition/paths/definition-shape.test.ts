import { describe, expect, it } from 'vitest';
import { importsOf, shapeOf } from './definition-shape';
import { caseOf } from './path-cases';

describe('the shape of a definition', () => {
  it('reads the builder, the expression and each check of the chain, its negation, target, other arguments and callback', () => {
    const shape = shapeOf(`Then.Fact(
      'the order {orderId:string} is archived',
    ).updatedIn(ordersDb.tables.orders, (updated, { orderId }) => {}).not.requested(inventory, throughout(3000));`);

    expect(shape).toEqual({
      builder: 'Then.Fact',
      pattern: 'the order {orderId:string} is archived',
      builderValues: [],
      builderCallbacks: [],
      chain: [
        {
          method: 'updatedIn',
          negated: false,
          values: ['ordersDb.tables.orders'],
          callbacks: [['updated', '{orderId}']],
        },
        {
          method: 'requested',
          negated: true,
          values: ['inventory', 'throughout(3000)'],
          callbacks: [],
        },
      ],
    });
  });

  it('reads the callback a builder takes itself', () => {
    expect(shapeOf("When.ActorPerforms('(the ){actor} archives it', ({ actor }) => actor.performs(archive));")).toMatchObject({
      builder: 'When.ActorPerforms',
      builderCallbacks: [['{actor}']],
      chain: [],
    });
  });

  it('reads no definition in code that calls no builder', () => {
    expect(shapeOf("const x = 'Then';")).toBeUndefined();
  });

  it('reads the names a file imports by their module', () => {
    const imports = importsOf("import assert from 'node:assert';\nimport { Then, immediately } from '@semantic-cucumber/cucumber';\n");

    expect([...imports].map(([module, names]) => [module, [...names]])).toEqual([
      ['node:assert', ['assert']],
      ['@semantic-cucumber/cucumber', ['Then', 'immediately']],
    ]);
  });
});

describe('the case of a path', () => {
  it('keeps the deciding answers, tells what the project names as existing or new, and leaves out where it goes', () => {
    const answers = [
      ['operation', 'updatedIn'],
      ['occurrence', 'absent'],
      ['system', 'ordersDb'],
      ['part', 'tables.orders'],
      ['budget', 'immediately'],
      ['more1', 'more'],
      ['operation2', 'requested'],
      ['system2', 'newSystem'],
      ['file', 'steps/a.steps.ts'],
    ] as const;

    expect(caseOf('Then', false, answers)).toBe(
      'Then · operation=updatedIn · occurrence=absent · system=existing · part=existing · budget=immediately · more=more · #2 operation=requested · #2 system=new',
    );
  });

  it('tells a migration and an API part apart', () => {
    expect(
      caseOf('Given', true, [
        ['intent', 'apiDown'],
        ['target1', 'catalog.readProduct'],
      ]),
    ).toBe('Given (migrated) · intent=apiDown · target=existing part');
  });
});
