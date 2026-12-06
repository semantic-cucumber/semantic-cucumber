import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ScenarioQuery, ScenarioSearchView } from '../../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from '../lsp-session';

const DELETE_ACCOUNT = 'test/integration/features/accounts/delete-account.feature';
const CUSTOMERS_DB = { name: 'customersDb', kind: 'SqlDatabase', kindLabel: 'SQL database' };

let project: string;
let session: LspSession;

/** The scenarios of the project's features, every one a plain scenario in customers. */
function scenarioCount(): number {
  const features = path.join(project, 'test/integration/features');
  return fs
    .readdirSync(features, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.feature'))
    .flatMap((file) => fs.readFileSync(path.join(features, file), 'utf8').split('\n'))
    .filter((written) => /^\s*Scenario:/.test(written)).length;
}

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-search-'));
  fs.cpSync(path.join(CUSTOMERS, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(CUSTOMERS, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  session = await openSession(project);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

const search = (query: Partial<ScenarioQuery>) => session.request<ScenarioSearchView>('semanticCucumber/scenarioSearch', { text: '', ranking: 'all', filters: {}, ...query });
const reveal = (relative: string, line: number, lines?: { readonly highlighted: readonly number[]; readonly dimmed: readonly number[] }) => ({
  title: '',
  command: 'semanticCucumber.reveal',
  arguments: [
    {
      location: { uri: uriOf(path.join(project, relative)), range: { start: { line, character: 0 }, end: { line, character: 0 } } },
      ...(lines === undefined ? {} : { highlightedLines: lines.highlighted, dimmedLines: lines.dimmed }),
    },
  ],
});

describe('searching the scenarios', () => {
  it('lists every scenario by file, each with its shape', async () => {
    const view = await search({});
    const deletes = view.results.filter((result) => result.file === DELETE_ACCOUNT);

    expect(view.count).toBe(`${scenarioCount()} of ${scenarioCount()} scenarios`);
    expect(view.results).toHaveLength(scenarioCount());
    expect(deletes).toEqual([
      { scenario: { text: 'A customer deletes the account', link: reveal(DELETE_ACCOUNT, 11) }, file: DELETE_ACCOUNT, reason: '7 steps · 1 system · 1 actor', systems: [CUSTOMERS_DB] },
      { scenario: { text: 'A visitor cannot delete an account', link: reveal(DELETE_ACCOUNT, 17) }, file: DELETE_ACCOUNT, reason: '6 steps · 1 system · 2 actors', systems: [CUSTOMERS_DB] },
    ]);
  });

  it('keeps the scenarios whose name or steps hold every word typed', async () => {
    const view = await search({ text: 'deletes the account' });

    expect(view.results.map((result) => result.scenario.text)).toEqual(['A customer deletes the account', 'A visitor cannot delete an account']);
    expect(view.count).toBe(`2 of ${scenarioCount()} scenarios`);
  });

  it('counts each facet value on what the other filters leave, and narrows by the values picked', async () => {
    const view = await search({ text: 'deletes the account', filters: { action: ['Delete my account'] } });
    const actions = view.facets.find((facet) => facet.group === 'action');

    expect(actions?.values).toContainEqual({ value: 'Delete my account', label: 'Delete my account', count: 2, picked: true });
    expect(view.results).toHaveLength(2);
  });

  it('offers the facets in a fixed order, those of the last run off when no run played', async () => {
    const view = await search({});

    expect(view.facets.map((facet) => [facet.group, facet.label, facet.enabled])).toEqual([
      ['kind', 'System kind', true],
      ['system', 'System', true],
      ['actor', 'Actor', true],
      ['action', 'Use case', true],
      ['migration', 'Migration', true],
      ['case', 'Case', false],
      ['status', 'Last run', false],
      ['effect', 'Effect of the When', false],
    ]);
  });

  it('offers the rankings, those of the last run off when no run played', async () => {
    const view = await search({});

    expect(view.rankings.map((ranking) => [ranking.ranking, ranking.label, ranking.enabled])).toEqual([
      ['all', 'All', true],
      ['defects', 'Most defects', true],
      ['complex', 'Most complex', true],
      ['notMigrated', 'Not migrated', true],
      ['failed', 'Failed', false],
      ['slowest', 'Slowest', false],
    ]);
  });

  // The background's lines 8 and 9 pose the account and the address, 14 and 15 check them, 20 checks nothing changed in its table;
  // the customer introduced at 7, the act and the status it receives touch no system.
  it('opens a scenario found on a system with the steps that touch it highlighted, those of its background too, the others dimmed', async () => {
    const view = await search({ filters: { system: ['customersDb'] } });
    const links = view.results.filter((result) => result.file === DELETE_ACCOUNT).map((result) => result.scenario.link);

    expect(links).toEqual([
      reveal(DELETE_ACCOUNT, 11, { highlighted: [8, 9, 14, 15], dimmed: [7, 12, 13] }),
      reveal(DELETE_ACCOUNT, 17, { highlighted: [8, 9, 20], dimmed: [7, 18, 19] }),
    ]);
  });

  it('opens a scenario found on a kind of system with the steps that touch a system of that kind highlighted', async () => {
    const view = await search({ filters: { kind: ['SQL database'] } });
    const link = view.results.find((result) => result.scenario.text === 'A customer deletes the account')?.scenario.link;

    expect(link).toEqual(reveal(DELETE_ACCOUNT, 11, { highlighted: [8, 9, 14, 15], dimmed: [7, 12, 13] }));
  });

  it('says when nothing is found', async () => {
    const view = await search({ ranking: 'notMigrated' });

    expect(view.results).toEqual([]);
    expect(view.empty).toBe('No scenario found.');
  });
});
