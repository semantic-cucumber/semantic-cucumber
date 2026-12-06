import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { exampleRowsOf } from '../../../../../src/entry-points/lsp/workspace/feature-steps';
import { withExampleValues } from '../../../../../src/vocabulary/scenario-identity';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardResult, WizardStart, WizardState } from '../../../../../src/entry-points/lsp/protocol';
import { fixtureProject, SOURCES } from '../../fixture-project';
import { openSession, type LspSession } from '../../lsp-session';

const FEATURE = [
  'Feature: Cart',
  '',
  '  Scenario: one',
  '    Then the cart holds 2 items',
  '',
  '  Scenario Outline: the cart holds what was added',
  '    Then the cart holds <quantity> items of "<sku>"',
  '    And the cart costs <total> for <quantity> items',
  '    When <quantity> items are added',
  '',
  '    Examples: small carts',
  '      | quantity | sku      | total   |',
  '      | 3        | mug-blue | 12      |',
  '      | 1        | tee-red  | nothing |',
  '',
  '    Examples: one more',
  '      | quantity | sku   | total |',
  '      | 7        | a\\|b | 30    |',
  '',
  '  Scenario Outline: some rows already read',
  '    Then the order is archived for <count> days',
  '',
  '    Examples:',
  '      | count |',
  '      | 3     |',
  '      | ever  |',
  '',
  '  Scenario: after',
  '    Then the cart is empty',
  '',
  '  Scenario Outline: rows read by two definitions, one of them plain',
  '    Then the cart weighs <total> for <quantity> items',
  '',
  '    Examples:',
  '      | total | quantity |',
  '      | 12    | 3        |',
  '      | 30    | 7        |',
  '',
  '  Scenario Outline: rows read by two definitions the migrated phrase keeps apart',
  '    Then the cart ships <price> for <quantity> items',
  '',
  '    Examples:',
  '      | price | quantity |',
  '      | free  | 3        |',
  '      | 30    | 7        |',
  '',
].join('\n');

describe('the rows an outline is played with', () => {
  it('reads each row of each of its examples, a value by column', () => {
    expect(exampleRowsOf(FEATURE, 5).map((row) => Object.fromEntries(row.values))).toEqual([
      { quantity: '3', sku: 'mug-blue', total: '12' },
      { quantity: '1', sku: 'tee-red', total: 'nothing' },
      { quantity: '7', sku: 'a|b', total: '30' },
    ]);
  });

  it('reads none for a scenario, nor those of the outline after it', () => {
    expect(exampleRowsOf(FEATURE, 2)).toEqual([]);
    expect(exampleRowsOf(FEATURE, 27)).toEqual([]);
  });

  it('reads an escaped backslash at the end of a cell as the end of that cell', () => {
    const feature = ['Feature: F', '  Scenario Outline: o', '    Then <folder> holds <count>', '    Examples:', '      | folder | count |', String.raw`      | C:\\| 3     |`, String.raw`      | a\|b   | 1     |`].join('\n');

    expect(exampleRowsOf(feature, 1).map((row) => Object.fromEntries(row.values))).toEqual([{ folder: 'C:\\', count: '3' }, { folder: 'a|b', count: '1' }]);
  });

  it('keeps a backslash that escapes nothing, as Gherkin does, and reads \\n as a line break', () => {
    const feature = ['Feature: F', '  Scenario Outline: o', '    Then <folder> holds <count>', '    Examples:', '      | folder | count |', String.raw`      | 7\ | a\tb |`, String.raw`      | a\nb | 1 |`].join('\n');

    expect(exampleRowsOf(feature, 1).map((row) => Object.fromEntries(row.values))).toEqual([{ folder: '7\\', count: 'a\\tb' }, { folder: 'a\nb', count: '1' }]);
  });

  it('plays a step with a row: each column it names takes its value, another is left as written', () => {
    expect(withExampleValues('the cart holds <quantity> items of "<sku>" for <someone>', new Map([['quantity', '3'], ['sku', 'mug-blue']]))).toBe('the cart holds 3 items of "mug-blue" for <someone>');
  });
});

describe('creating the definition of a step of an outline', () => {
  const ARCHIVED = { path: 'steps/archived.steps.ts', text: "import { Then } from '@semantic-cucumber/cucumber';\nThen.Result('the order is archived for {days:int} days', () => {});\n" };
  const WEIGHED = { path: 'steps/weighed.steps.ts', text: "import { Then } from '@semantic-cucumber/cucumber';\n\nThen.Result('the cart weighs 12 for {count:int} items', () => {});\n\nThen('the cart weighs 30 for {int} items', async (count: number) => {\n  check(count);\n});\n\nThen.Result('the cart ships free for {count:int} items', () => {});\n\nThen('the cart ships 30 for {int} items', async (count: number) => {\n  check(count);\n});\n" };
  const { root } = fixtureProject([...SOURCES, ARCHIVED, WEIGHED], [{ path: 'features/cart.feature', text: FEATURE }]);
  const feature = uriOf(path.join(root, 'features/cart.feature'));
  let session: LspSession;

  afterAll(async () => {
    await session?.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const walked = async (line: number, answers: readonly (readonly [string, string])[]) => {
    session ??= await openSession(root);
    let state = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'definition', at: { uri: feature, range: { start: { line, character: 0 }, end: { line, character: 0 } } } } satisfies WizardStart);
    for (const [step, value] of answers) state = await session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step, value } });
    return state;
  };

  it('takes its phrase from the step as a row of the examples plays it, never from the columns it names', async () => {
    const state = await walked(6, [['operation', 'Result']]);

    expect(state.preview?.code).toContain("'the cart holds {value:int} items of {value2:string}'");
    expect(state.subject).toBe('Then the cart holds <quantity> items of "<sku>"');
    expect(state.warnings).toBeUndefined();
  });

  it('has a step rewritten as the feature writes it, its columns kept, and reads it as a row plays it', async () => {
    const asking = await walked(8, [['operation', 'ActorPerforms']]);
    const rewritten = await walked(8, [['operation', 'ActorPerforms'], ['actorStep', 'the customer adds <quantity> items'], ['action', 'archiveOrder']]);

    expect(asking.step).toMatchObject({ id: 'actorStep', kind: 'text', value: '<quantity> items are added' });
    expect(rewritten.recap.lines.map((line) => line.text)).toContain('The step is rewritten: the customer adds <quantity> items');
    expect(rewritten.preview?.code).toContain("'the {actor} adds {value:int} items'");
  });

  it('warns of the rows the rewritten step leaves unread, not of those the step it replaces would', async () => {
    const rewritten = await walked(8, [['operation', 'ActorPerforms'], ['actorStep', 'the customer adds <quantity> items'], ['action', 'archiveOrder']]);

    expect(rewritten.warnings).toBeUndefined();
  });

  it('draws the phrase from the first row no definition reads yet, so that none is read twice', async () => {
    const state = await walked(20, [['operation', 'Result']]);

    expect(state.preview?.code).toContain("'the order is archived for ever days'");
    expect(state.warnings).toBeUndefined();
  });

  describe('when its rows are read by two definitions, one of them plain', () => {
    const line = FEATURE.split('\n').findIndex((written) => written.includes('the cart weighs <total>'));
    const steps = uriOf(path.join(root, 'steps/weighed.steps.ts'));
    const written = (edit: unknown) => {
      const { changes, documentChanges } = edit as { changes?: Record<string, { newText: string }[]>; documentChanges?: { textDocument?: { uri: string }; edits?: { newText: string }[] }[] };
      return changes?.[steps]?.[0]?.newText ?? documentChanges?.find((change) => change.textDocument?.uri === steps)?.edits?.[0]?.newText ?? '';
    };

    it('migrates the plain one and leaves the semantic one where it is', async () => {
      const done = await walked(line, [['operation', 'Result'], ['file', 'steps/weighed.steps.ts']]);
      const result = await session.request<WizardResult>('semanticCucumber/wizard/finish', { session: done.session });

      expect(written(result.edit)).toContain("Then.Result('the cart weighs 12 for {count:int} items', () => {});");
      expect(written(result.edit)).not.toContain("Then('the cart weighs 30 for {int} items'");
    });

    it('does not call unread a row the semantic one still reads', async () => {
      const shipped = FEATURE.split('\n').findIndex((text) => text.includes('the cart ships <price>'));
      const done = await walked(shipped, [['operation', 'Result'], ['file', 'steps/weighed.steps.ts']]);

      expect(done.preview?.code).toContain("'the cart ships {value:int} for {value2:int} items'");
      expect(done.warnings).toBeUndefined();
    });

    it('draws the phrase from a row the plain one reads', async () => {
      const done = await walked(line, [['operation', 'Result'], ['file', 'steps/weighed.steps.ts']]);

      expect(done.preview?.code).toContain("'the cart weighs {value:int} for {value2:int} items'");
    });
  });

  it('warns when the phrase drawn from the first row does not read every other', async () => {
    const state = await walked(7, [['operation', 'Result']]);

    expect(state.preview?.code).toContain("'the cart costs {value:int} for {value2:int} items'");
    expect(state.warnings).toEqual(['The phrase is drawn from one row of the examples and does not read 1 of the 2 others, such as: the cart costs nothing for 1 items']);
  });
});
