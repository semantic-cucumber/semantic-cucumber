import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uriOf } from '../../../src/entry-points/lsp/workspace/locations';
import type { ComposedScenario, ComposerView, Location, WizardResult, WizardStart, WizardState } from '../../../src/entry-points/lsp/protocol';
import { fixtureProject, SOURCES } from './fixture-project';
import { openSession, type LspSession } from './lsp-session';

const PLAIN = { path: 'steps/plain.steps.ts', text: "import { Given } from '@cucumber/cucumber';\nGiven(/^the legacy orders are loaded$/, async () => {});\n" };
const ACTOR_IS = { path: 'steps/actor.steps.ts', text: "import { Given } from '@semantic-cucumber/cucumber';\nGiven.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => Actors.create(actorName, actorType));\n" };
const WRITTEN = 'Feature: Orders\n\n  Scenario: Old\n    When a merchandiser lists the orders\n';
const { root } = fixtureProject([...SOURCES, ACTOR_IS, PLAIN], [{ path: 'features/order/new.feature', text: WRITTEN }]);
const uri = uriOf(path.join(root, 'features/order/new.feature'));
let session: LspSession;

beforeAll(async () => {
  session = await openSession(root);
  session.open(uri, WRITTEN);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(root, { recursive: true, force: true });
});

const at = (line: number): Location => ({ uri, range: { start: { line, character: 0 }, end: { line, character: 0 } } });
const featureWritten = (edit: unknown) => {
  const { changes, documentChanges } = edit as { changes?: Record<string, { newText: string }[]>; documentChanges?: { textDocument?: { uri: string }; edits?: { newText: string }[] }[] };
  return changes?.[uri]?.[0]?.newText ?? documentChanges?.find((change) => change.textDocument?.uri === uri)?.edits?.[0]?.newText;
};

describe('the composer, served', () => {
  it('reads the scenario composed for a feature', async () => {
    const composed = await session.request<ComposerView>('semanticCucumber/composer', { uri, text: '  Scenario: New\n    When a customer lists the orders' } satisfies ComposedScenario);

    expect(composed.title).toBe('New');
    expect(composed.steps.map((step) => [step.text, step.state])).toEqual([['a customer lists the orders', 'semantic']]);
    expect(composed.write).toBe('Add to the feature');
  });

  it('writes a new scenario at the end of the feature, telling where it now stands', async () => {
    const written = await session.request<{ edit: unknown; scenario: Location }>('semanticCucumber/composer/write', { uri, text: '  Scenario: New\n    When a customer lists the orders' });

    expect(featureWritten(written.edit)).toBe(`${WRITTEN}\n  Scenario: New\n    When a customer lists the orders\n`);
    expect(written.scenario).toEqual(at(5));
  });

  it('writes a scenario edited in place of the one it was', async () => {
    const written = await session.request<{ edit: unknown; scenario: Location }>('semanticCucumber/composer/write', { uri, line: 3, text: '  Scenario: Renamed\n    When a customer lists the orders' });

    expect(featureWritten(written.edit)).toBe('Feature: Orders\n\n  Scenario: Renamed\n    When a customer lists the orders\n');
    expect(written.scenario).toEqual(at(2));
  });

  it('presents a name from a step composed, the scenario written with the presentation', async () => {
    const text = '  Scenario: New\n    When Paul lists the orders';
    const started = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'presentation', composed: { uri, text, step: 1 } } satisfies WizardStart);
    const answered = await session.request<WizardState>('semanticCucumber/wizard/move', { session: started.session, move: { kind: 'answer', step: 'who', value: 'customer' } });
    const result = await session.request<WizardResult>('semanticCucumber/wizard/finish', { session: answered.session });

    expect(featureWritten(result.edit)).toBe(`${WRITTEN}\n  Scenario: New\n    Given Paul is a customer\n    When Paul lists the orders\n`);
    expect(result.scenario).toEqual(at(5));
  });

  it('creates the definition of a step composed, the scenario written with it', async () => {
    const text = '  Scenario: New\n    Then the order is gone';
    let state = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'definition', composed: { uri, line: 2, text, step: 1 } } satisfies WizardStart);
    for (const [step, value] of [['operation', 'Result'], ['file', 'steps/new.steps.ts']]) {
      state = await session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step, value } });
    }
    const result = await session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });
    const steps = uriOf(path.join(root, 'steps/new.steps.ts'));
    const { documentChanges = [] } = result.edit as { documentChanges?: { textDocument?: { uri: string }; edits?: { newText: string }[] }[] };

    expect(state.subject).toBe('Then the order is gone');
    expect(documentChanges.find((change) => change.textDocument?.uri === steps)?.edits?.[0]?.newText).toContain("Then.Result(\n  'the order is gone',");
    expect(featureWritten(result.edit)).toBe('Feature: Orders\n\n  Scenario: New\n    Then the order is gone\n');
    expect(result.scenario).toEqual(at(2));
  });

  it('refuses a step the scenario composed does not hold', async () => {
    await expect(session.request('semanticCucumber/wizard/start', { kind: 'definition', composed: { uri, text: '  Scenario: New', step: 4 } })).rejects.toThrow('No step at this line of the scenario composed.');
  });
});

describe('the use case a scenario tests, asked before it is observed', () => {
  it('offers the use cases of the project while the When plays none, those of the feature’s domain marked', async () => {
    const composed = await session.request<ComposerView>('semanticCucumber/composer', { uri, line: 2, text: '  Scenario: Old\n    Given the legacy orders are loaded\n    When a customer purges the orders' } satisfies ComposedScenario);

    expect(composed.observe?.useCases).toEqual(expect.arrayContaining([{ name: 'listOrders', description: 'List the orders', inDomain: true }]));
  });

  it('asks nothing of the kind once the When plays a use case', async () => {
    const composed = await session.request<ComposerView>('semanticCucumber/composer', { uri, line: 2, text: '  Scenario: Old\n    Given the legacy orders are loaded\n    When a customer lists the orders' } satisfies ComposedScenario);

    expect(composed.observe).toBeDefined();
    expect(composed.observe?.useCases).toBeUndefined();
  });

  it('takes the use case chosen as the answer of the When it is asked for, its other questions asked as before', async () => {
    const text = '  Scenario: New\n    When a customer purges the orders';
    let state = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'definition', composed: { uri, line: 2, text, step: 1, useCase: { existing: 'deleteOrder' } } } satisfies WizardStart);
    const asked: string[] = [];
    for (let left = 6; state.step !== undefined && left > 0; left -= 1) {
      asked.push(state.step.id);
      const value = state.step.id === 'file' ? 'steps/new.steps.ts' : state.step.kind === 'choice' ? (state.step.sections[0]?.options[0]?.id ?? '') : 'x';
      state = await session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step: state.step.id, value } });
    }
    const result = await session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });
    const { documentChanges = [] } = result.edit as { documentChanges?: { textDocument?: { uri: string }; edits?: { newText: string }[] }[] };

    expect(asked).not.toContain('operation');
    expect(asked).not.toContain('action');
    expect(documentChanges.map((change) => change.edits?.[0]?.newText ?? '').join('\n')).toMatch(/When\.ActorPerforms\([\s\S]*deleteOrder/);
  });

  it('opens the declaration of a new use case already described, its name proposed from the description', async () => {
    const text = '  Scenario: New\n    When a customer purges the orders';
    let state = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'definition', composed: { uri, line: 2, text, step: 1, useCase: { described: 'Purge the orders' } } } satisfies WizardStart);
    for (let left = 6; state.step !== undefined && left > 0; left -= 1) {
      const value = state.step.id === 'file' ? 'steps/new.steps.ts' : state.step.kind === 'choice' ? (state.step.sections[0]?.options[0]?.id ?? '') : 'x';
      state = await session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step: state.step.id, value } });
    }
    const result = await session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });

    expect(result.next).toEqual(expect.objectContaining({ kind: 'useCase', answers: [['name', 'purgeTheOrders'], ['description', 'Purge the orders']] }));
  });
});

