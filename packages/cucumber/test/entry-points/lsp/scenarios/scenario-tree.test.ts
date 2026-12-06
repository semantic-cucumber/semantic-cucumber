import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CUSTOMERS, inCustomers, openSession, type LspSession } from '../lsp-session';

interface ScenarioItem {
  readonly label: string;
  readonly uri: string;
  readonly range: { readonly start: { readonly line: number } };
  readonly target: string;
  readonly children: readonly ScenarioItem[];
}

const DELETE_ACCOUNT = 'test/integration/features/accounts/delete-account.feature';
const DRAFT = 'test/integration/features/accounts/outline-draft.feature';
const FEATURES = path.join(CUSTOMERS, 'test/integration/features');

const shape = (item: ScenarioItem): unknown => ({ label: item.label, line: item.range.start.line, target: item.target, children: item.children.map(shape) });

let session: LspSession;

beforeAll(async () => {
  session = await openSession();
  session.open(
    inCustomers(DRAFT),
    ['Feature: Outline draft', '  Scenario Outline: A customer pays <amount>', '    Given Alice is a customer', '    Examples:', '      | amount |', '      | 10     |', '      | 10     |', '      | 20     |', ''].join('\n'),
  );
});

afterAll(async () => {
  await session.shutdown();
});

describe('the scenarios of the Testing view', () => {
  it('of a feature: the feature, then each scenario, each a target run takes', async () => {
    const [feature] = await session.request<ScenarioItem[]>('semanticCucumber/scenarios', { uri: inCustomers(DELETE_ACCOUNT) });

    expect(feature?.uri).toBe(inCustomers(DELETE_ACCOUNT));
    expect(shape(feature!)).toEqual({
      label: 'Delete an account',
      line: 0,
      target: DELETE_ACCOUNT,
      children: [
        { label: 'A customer deletes the account', line: 11, target: `${DELETE_ACCOUNT}:12`, children: [] },
        { label: 'A visitor cannot delete an account', line: 17, target: `${DELETE_ACCOUNT}:18`, children: [] },
      ],
    });
  });

  it('of an outline: each example row, named with its values, its line added where two rows read alike', async () => {
    const [feature] = await session.request<ScenarioItem[]>('semanticCucumber/scenarios', { uri: inCustomers(DRAFT) });

    expect(shape(feature!.children[0]!)).toEqual({
      label: 'A customer pays <amount>',
      line: 1,
      target: `${DRAFT}:2`,
      children: [
        { label: 'A customer pays 10 — line 6', line: 5, target: `${DRAFT}:6`, children: [] },
        { label: 'A customer pays 10 — line 7', line: 6, target: `${DRAFT}:7`, children: [] },
        { label: 'A customer pays 20', line: 7, target: `${DRAFT}:8`, children: [] },
      ],
    });
  });

  it('of the whole project: every feature, the one not yet saved included', async () => {
    const onDisk = fs.readdirSync(FEATURES, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.feature'));
    const features = await session.request<ScenarioItem[]>('semanticCucumber/scenarios', {});

    expect(features.map((feature) => feature.uri).sort()).toEqual([...onDisk.map((file) => inCustomers(path.join('test/integration/features', file))), inCustomers(DRAFT)].sort());
  });
});
