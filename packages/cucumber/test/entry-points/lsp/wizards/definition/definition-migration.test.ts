import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { definitionStatementAt } from '../../../../../src/authoring/source/definition-statements';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardStart, WizardState, WizardResult } from '../../../../../src/entry-points/lsp/protocol';
import { fixtureProject, type FixtureFile } from '../../fixture-project';
import { openSession, type LspSession } from '../../lsp-session';

const STEPS = `import { Then, When } from '@semantic-cucumber/cucumber';

When(/^a customer calls (GET|POST) (\\S+)$/, async (method: string, route: string) => {
  await call(method, route);
});

Then('the order is archived', async () => {
  expect(await read()).toBe('archived');
});

Then(/^the order "(.*)" has no owner$/, async (orderId: string) => {
  await expectNoOwner(orderId);
});

Then('the order is paid', async () => {
  expect(await read()).toBe('paid');
});

Then.HttpStatus('the response status is {int}');
`;

const FEATURE = 'Feature: f\n\n  Scenario: one\n    When a customer calls GET /v1/orders/1\n    Then the order is archived\n    And the order "1" has no owner\n\n  Scenario: two\n    When a customer calls POST /v1/orders\n    Then the order "2" has no owner\n\n  Scenario: three\n    Then the order is paid\n\n  Scenario: four\n    Then the order is paid\n\n  Scenario: five\n    Then the order is paid\n';

const SOURCES: FixtureFile[] = [
  { path: 'semantics/init.ts', text: "import { initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ actors: { customer: Customer } });\n" },
  { path: 'steps/order.steps.ts', text: STEPS },
];

describe('the code a migrated definition leaves', () => {
  it('is its whole statement, with the blank line after it, and the body it was written with', () => {
    const line = STEPS.split('\n').findIndex((written) => written.startsWith("Then('the order"));
    const statement = definitionStatementAt(STEPS, line);

    expect(statement === undefined ? undefined : STEPS.slice(statement.start, statement.end)).toBe("Then('the order is archived', async () => {\n  expect(await read()).toBe('archived');\n});\n\n");
    expect(statement?.body).toBe("async () => {\n  expect(await read()).toBe('archived');\n}");
  });

  it('is its whole statement when it checks an absence, the negation and its call included', () => {
    const source = "Then.Fact('no mail leaves')\n  .not.sent(Mail.outbox, immediately());\n\nThen.Fact('next');\n";
    const statement = definitionStatementAt(source, 0);

    expect(statement === undefined ? undefined : source.slice(statement.start, statement.end)).toBe("Then.Fact('no mail leaves')\n  .not.sent(Mail.outbox, immediately());\n\n");
  });

  it('is its whole statement in a file of Windows line endings, the blank line after it included', () => {
    const source = "Then('a', () => {\r\n  check();\r\n});\r\n\r\nThen('b', () => {});\r\n";
    const statement = definitionStatementAt(source, 0);

    expect(statement === undefined ? undefined : source.slice(statement.start, statement.end)).toBe("Then('a', () => {\r\n  check();\r\n});\r\n\r\n");
  });

  it('is its body as written, comments included, whatever they hold', () => {
    const source = "Then('a', 'shared', () => {\n  // 1) don't stop, here\n  check();\n});\n";

    expect(definitionStatementAt(source, 0)?.body).toBe("() => {\n  // 1) don't stop, here\n  check();\n}");
  });

  it('is nothing where no step definition starts', () => {
    expect(definitionStatementAt(STEPS, 0)).toBeUndefined();
  });
});

describe('migrating a plain step', () => {
  const { root } = fixtureProject(SOURCES, [{ path: 'features/order.feature', text: FEATURE }]);
  const feature = uriOf(path.join(root, 'features/order.feature'));
  const steps = uriOf(path.join(root, 'steps/order.steps.ts'));
  let session: LspSession;

  afterAll(async () => {
    await session?.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const start = async (line: number) => {
    session ??= await openSession(root);
    return session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'definition', at: { uri: feature, range: { start: { line, character: 0 }, end: { line, character: 0 } } } } satisfies WizardStart);
  };
  const walk = async (line: number, answers: readonly (readonly [string, string])[]) => {
    let state = await start(line);
    for (const [step, value] of answers) state = await session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step, value } });
    return state;
  };
  const finish = (state: WizardState) => session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });
  const written = (result: WizardResult, uri: string) => {
    const { changes, documentChanges } = result.edit as { changes?: Record<string, { newText: string }[]>; documentChanges?: { textDocument?: { uri: string }; edits?: { newText: string }[] }[] };
    return changes?.[uri]?.[0]?.newText ?? documentChanges?.find((change) => change.textDocument?.uri === uri)?.edits?.[0]?.newText;
  };

  it('replaces the plain definition only the step used, the semantic one going where the author says', async () => {
    const done = await walk(4, [
      ['operation', 'Result'],
      ['file', 'steps/new.steps.ts'],
    ]);
    const result = await finish(done);

    expect(done.summary).toContain('The plain definition in steps/order.steps.ts, which only this step used, is removed.');
    expect(written(result, uriOf(path.join(root, 'steps/new.steps.ts')))).toContain("Then.Result(\n  'the order is archived',");
    expect(written(result, steps)).not.toContain("Then('the order is archived'");
    expect(written(result, steps)).toContain("Then(/^the order \"(.*)\" has no owner$/");
  });

  it('keeps the phrase when it reads every step sharing the plain definition: the plain body chained, in its place', async () => {
    const done = await walk(5, [['operation', 'Result']]);
    const result = await finish(done);
    const order = written(result, steps) ?? '';

    expect(done.step).toBeUndefined();
    expect(done.preview?.code).toMatch(/\)\.forLegacyScenarios\(async \(orderId: string\) => \{\n {2}await expectNoOwner\(orderId\);\n\}\);$/);
    expect(done.summary).toContain('The plain definition becomes the .forLegacyScenarios body of the semantic one: the 1 other step that uses it plays it until its scenario is all semantic.');
    expect(order).toContain("});\n\nThen.Result(\n  'the order {value:string} has no owner',");
    expect(order).not.toContain('Then(/^the order "(.*)" has no owner$/');
  });

  it('keeps the plain body for the other scenarios that play the very same step, each of them counted', async () => {
    const done = await walk(12, [['operation', 'Result']]);
    const result = await finish(done);

    expect(done.summary).toContain('The plain definition becomes the .forLegacyScenarios body of the semantic one: the 2 other steps that use it play it until their scenarios are all semantic.');
    expect(written(result, steps)).toMatch(/'the order is paid',[\s\S]*\)\.forLegacyScenarios\(async \(\) => \{\n {2}expect\(await read\(\)\)\.toBe\('paid'\);\n\}\);/);
  });

  it('tells the step migrated from the others in a feature edited and not saved yet, its lines shifted', async () => {
    session ??= await openSession(root);
    session.open(feature, `# typed, not saved\n${FEATURE}`);
    try {
      const done = await walk(5, [
        ['operation', 'Result'],
        ['file', 'steps/new.steps.ts'],
      ]);

      expect(done.summary).toContain('The plain definition in steps/order.steps.ts, which only this step used, is removed.');
    } finally {
      session.closeDocument(feature);
    }
  });

  it("asks a phrase of the step's own when its semantic phrase does not read them all", async () => {
    const asked = await walk(3, [
      ['operation', 'ActorPerforms'],
      ['action', 'new'],
    ]);
    const check = (value: string) => session.request('semanticCucumber/wizard/check', { session: asked.session, step: 'semanticPhrase', value });

    expect(asked.step).toMatchObject({ id: 'semanticPhrase', kind: 'text', question: 'Its semantic phrase?', value: 'a customer calls GET /v1/orders/1' });
    expect(asked.step?.hint).toBe('Its phrase does not read "a customer calls POST /v1/orders", which shares the plain definition: give this step a phrase of its own; the other steps keep the plain definition.');
    expect(await check('a customer calls GET /v1/orders/2')).toEqual({ ok: false, message: 'The plain definition still reads it: the step would be ambiguous' });
    expect(await check('a customer reads the order "1"')).toEqual({ ok: true });
  });

  it('walks on from the new phrase, rewrites the step and keeps the plain definition for the others', async () => {
    const done = await walk(3, [
      ['operation', 'ActorPerforms'],
      ['action', 'new'],
      ['semanticPhrase', 'a customer reads the order "1"'],
      ['file', 'steps/new.steps.ts'],
    ]);
    const result = await finish(done);

    expect(done.preview?.code).toContain("'a {actor} reads the order {value:string}'");
    expect(done.summary).toContain('The step is rewritten: a customer reads the order "1"; the plain definition stays for the 1 other step that uses it.');
    expect(written(result, feature)).toContain('    When a customer reads the order "1"\n');
    expect(written(result, steps)).toBeUndefined();
  });
});
