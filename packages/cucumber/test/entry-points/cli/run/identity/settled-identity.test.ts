import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Prompter } from '../../../../../src/entry-points/cli/generate/questions';
import { settledIdentity } from '../../../../../src/entry-points/cli/run/identity/settled-identity';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { ProjectStore } from '../../../../../src/workspace/history/project-store';
import { machineMeasurer } from '../../../../../src/workspace/history/run-history';
import { ProjectRegistry } from '../../../../../src/workspace/registry/project-registry';
import { snapshot } from '../../../../workspace/history/history-fixtures';

const FORMER = 'k3v9x2mq4tza';
const CORRECTED = 'bq7n4x8wz2kd';
const BILLING = 'git@example.com:shop/billing.git';
const ORDERS = 'git@example.com:shop/orders.git';

let home: string;
let project: string;
let store: ProjectStore;
let registry: ProjectRegistry;

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'settled-identity-')));
  project = path.join(home, 'billing');
  fs.mkdirSync(path.join(project, 'features'), { recursive: true });
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'billing' }));
  store = new ProjectStore(path.join(home, 'store'));
  registry = new ProjectRegistry(path.join(home, 'projects.json'));
  vi.spyOn(process, 'cwd').mockReturnValue(project);
});

afterEach(() => vi.restoreAllMocks());

const inGit = (...args: string[]) => execFileSync('git', ['-C', project, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();
const declare = (id: string) => fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), `{\n  "project": { "id": "${id}", "name": "Billing" },\n  "locale": "en"\n}\n`);
const configuration = () => fs.readFileSync(path.join(project, 'semantic-cucumber.json'), 'utf8');
const commitsUnder = (id: string) => store.history.track(id, 'main').map(({ revision }) => revision.commit);

function repositoryAt(address: string): void {
  inGit('init', '--quiet');
  inGit('remote', 'add', 'origin', address);
  inGit('commit', '--quiet', '--allow-empty', '-m', 'first');
}

function keepRuns(id: string, address: string, commits: readonly string[]): void {
  store.describe({ id, name: id === FORMER && address === ORDERS ? 'Orders' : 'Billing', repository: address });
  commits.forEach((commit, index) => store.history.record(id, snapshot({ at: `2026-12-0${index + 1}T10:00:00.000Z`, measuredBy: machineMeasurer({ file: path.join(home, 'projects.json'), env: {} }) }, { commit, branch: 'main', subject: `subject of ${commit}` })));
  const model = path.join(home, 'model.json');
  fs.writeFileSync(model, `{"of":"${commits.at(-1)}"}`);
  store.keepLatest(id, 'main', { model, at: new Date(`2026-12-0${commits.length}T10:00:00.000Z`) });
}

/** Three runs under a former id, the id corrected since. */
function correctedAfterThreeRuns(): void {
  repositoryAt(BILLING);
  declare(FORMER);
  keepRuns(FORMER, BILLING, ['b1', 'b2', 'b3']);
  registry.record({ path: project, name: 'billing', at: new Date(0), run: { at: new Date(0) } });
  declare(CORRECTED);
}

type Answer = string | boolean | readonly string[] | (() => boolean);

/** Someone in a terminal who picks a situation by its first words, ticks runs by theirs, and confirms or not. */
function answering(answers: readonly Answer[]) {
  const queue = [...answers];
  const asked: string[] = [];
  const next = (message: string): Exclude<Answer, () => boolean> => {
    asked.push(message);
    if (queue.length === 0) throw new Error(`Unexpected question: ${message}`);
    const answer = queue.shift()!;
    return typeof answer === 'function' ? answer() : answer;
  };
  const picked = (choices: readonly { readonly value: string; readonly name: string }[], words: string) => choices.find(({ name }) => name.includes(words))!.value;
  const prompter = {
    select: async (message: string, choices: never) => {
      const answer = next(message);
      return picked(choices, typeof answer === 'boolean' ? (answer ? 'Yes, go on' : 'No, back') : (answer as string));
    },
    choose: async (message: string, choices: never) => (next(message) as string[]).map((words) => picked(choices, words)),
  } as unknown as Prompter;
  return { prompter, asked, left: queue };
}

async function settle(answers: readonly Answer[] | 'nobody', { targets = [], env = {} }: { readonly targets?: readonly string[]; readonly env?: NodeJS.ProcessEnv } = {}) {
  const said: string[] = [];
  const person = answering(answers === 'nobody' ? [] : answers);
  const starts = await settledIdentity({
    options: { targets, tags: undefined, sources: { root: '.', rootGiven: false } } as never,
    cwd: project,
    console: { out: (line) => said.push(line), err: (line) => said.push(line) },
    translate: createTranslator(CATALOGS.en, 'en'),
    projects: { file: path.join(home, 'projects.json'), env },
    prompter: answers === 'nobody' ? undefined : async () => person.prompter,
  });
  expect(person.left).toEqual([]);
  return { starts, asked: person.asked, said: said.join('\n') };
}

describe('a run in a project whose id was corrected, runs kept under the former one', () => {
  beforeEach(correctedAfterThreeRuns);

  it('shows both ids and the runs kept, then moves them once confirmed, the former folder gone', async () => {
    const { starts, asked } = await settle(['those of this project', true]);

    expect(starts).toBe(true);
    expect(asked[0]).toMatch(new RegExp(`${FORMER}\\s+runs kept: 3, played elsewhere: 0[^]*${CORRECTED}`));
    expect(asked[1]).toContain(`3 runs go from ${FORMER} to ${CORRECTED}`);
    expect(commitsUnder(CORRECTED)).toEqual(['b1', 'b2', 'b3']);
    expect(fs.readFileSync(store.latest(CORRECTED, 'main')!.model, 'utf8')).toBe('{"of":"b3"}');
    expect(fs.existsSync(store.folderOf(FORMER))).toBe(false);
    expect((await settle([])).starts).toBe(true);
  });

  it('adds them to those already kept under the new id', async () => {
    store.describe({ id: CORRECTED, name: 'Billing', repository: BILLING });
    store.history.record(CORRECTED, snapshot({ at: '2026-12-09T10:00:00.000Z' }, { commit: 'b4', branch: 'main' }));

    await settle(['those of this project', true]);

    expect(commitsUnder(CORRECTED)).toEqual(['b1', 'b2', 'b3', 'b4']);
  });

  it('changes nothing before the confirmation: a no brings the question back', async () => {
    const { starts, asked } = await settle(['those of this project', false, 'I do not know']);

    expect(starts).toBe(false);
    expect(asked[2]).toBe(asked[0]);
    expect([commitsUnder(FORMER), commitsUnder(CORRECTED)]).toEqual([['b1', 'b2', 'b3'], []]);
  });

  it('lets a person tick the runs that are its own, the others left to the other project', async () => {
    const { asked } = await settle(['those of another project', ['subject of b3'], true]);

    expect(asked[2]).toMatch(new RegExp(`1 run goes to Billing.*Runs left under ${FORMER}: 2`));
    expect([commitsUnder(FORMER), commitsUnder(CORRECTED)]).toEqual([['b1', 'b2'], ['b3']]);
    expect(fs.readFileSync(store.latest(CORRECTED, 'main')!.model, 'utf8')).toBe('{"of":"b3"}');
    expect(store.latest(FORMER, 'main')).toBeUndefined();
    expect((await settle([])).starts).toBe(true);
  });

  it('leaves them all when none is ticked, and does not ask again', async () => {
    await settle(['those of another project', [], true]);

    expect([commitsUnder(FORMER), commitsUnder(CORRECTED)]).toEqual([['b1', 'b2', 'b3'], []]);
    expect(store.latest(FORMER, 'main')).toBeDefined();
    expect((await settle([])).starts).toBe(true);
  });

  it('puts the former id back when it changed by mistake, the rest of the file as it was written', async () => {
    const { said } = await settle(['changed by mistake', true]);

    expect(configuration()).toBe(`{\n  "project": { "id": "${FORMER}", "name": "Billing" },\n  "locale": "en"\n}\n`);
    expect(said).toContain('Commit it');
    expect(commitsUnder(FORMER)).toEqual(['b1', 'b2', 'b3']);
  });

  it('deletes them when they were trials, and no other project of the store', async () => {
    store.describe({ id: 'orders', name: 'Orders', repository: ORDERS });

    const { asked } = await settle(['of no use to anyone', true]);

    expect(asked[1]).toContain('for good');
    expect(store.projects().map(({ id }) => id)).toEqual(['orders']);
    expect(commitsUnder(CORRECTED)).toEqual([]);
  });

  it.each(['of no use to anyone', 'those of this project'])('deletes nothing that was not shown: a run that came during the question brings it back (%s)', async (situation) => {
    const late = snapshot({ at: '2026-12-08T10:00:00.000Z' }, { commit: 'late', branch: 'main' });
    const { starts, asked, said } = await settle([situation, () => (store.history.record(FORMER, late), true), 'I do not know']);

    expect(starts).toBe(false);
    expect(asked[2]).toContain('runs kept: 4, played elsewhere: 1');
    expect(said).toContain('Nothing was changed');
    expect(commitsUnder(FORMER)).toEqual(['b1', 'b2', 'b3', 'late']);
  });

  it('deletes nothing either when the same commit was only measured again during the question', async () => {
    const [kept] = store.history.track(FORMER, 'main');
    const again = { ...kept!, at: '2026-12-08T10:00:00.000Z' };

    const { starts } = await settle(['of no use to anyone', () => (store.history.record(FORMER, again), true), 'I do not know']);

    expect(starts).toBe(false);
    expect(commitsUnder(FORMER).sort()).toEqual(['b1', 'b2', 'b3']);
  });

  it.each(['of no use to anyone', 'those of this project'])('stops before it deletes a line a later version wrote (%s)', async (situation) => {
    fs.appendFileSync(path.join(store.folderOf(FORMER), 'history', 'main.jsonl'), '{"format":99}\n');

    const { starts, said } = await settle([situation, true]);

    expect(starts).toBe(false);
    expect(said).toContain('Update semantic-cucumber');
    expect(commitsUnder(FORMER)).toEqual(['b1', 'b2', 'b3']);
  });

  it('names the other folder of the machine that still bears the former id, before it takes or deletes its runs', async () => {
    const second = path.join(home, 'second');
    fs.mkdirSync(second);
    fs.writeFileSync(path.join(second, 'semantic-cucumber.json'), JSON.stringify({ project: { id: FORMER, name: 'Billing' } }));
    registry.record({ path: second, name: 'billing', at: new Date(0) });

    expect((await settle(['of no use to anyone', false, 'I do not know'])).asked[1]).toContain(second);
  });

  it('never takes in silence what a branch left under the former id: it asks on the way back, the runs named', async () => {
    await settle(['those of this project', true]);
    declare(FORMER);
    keepRuns(FORMER, BILLING, ['b4']);
    registry.record({ path: project, name: 'billing', at: new Date(1), run: { at: new Date(1) } });
    declare(CORRECTED);

    const { asked } = await settle(['those of this project', true]);

    expect(asked[0]).toContain('runs kept: 1');
    expect(commitsUnder(CORRECTED).sort()).toEqual(['b1', 'b2', 'b3', 'b4']);
  });

  describe('on a branch that still gives the former id, the history gone under the new one', () => {
    beforeEach(async () => {
      await settle(['those of this project', true]);
      registry.record({ path: project, name: 'billing', at: new Date(1), run: { at: new Date(1) } });
      declare(FORMER);
    });

    it('brings it back when the correction is given up', async () => {
      await settle(['those of this project', true]);

      expect(commitsUnder(FORMER)).toEqual(['b1', 'b2', 'b3']);
      expect(commitsUnder(CORRECTED)).toEqual([]);
    });

    it('leaves it apart for the branch, and asks again only once the folder left it and came back', async () => {
      await settle(['This branch has another id', true]);
      expect((await settle([])).starts).toBe(true);
      registry.record({ path: project, name: 'billing', at: new Date(2), run: { at: new Date(2) } });
      expect((await settle([])).starts).toBe(true);

      declare(CORRECTED);
      registry.record({ path: project, name: 'billing', at: new Date(3) });
      declare(FORMER);

      expect((await settle(['This branch has another id', true])).asked).toHaveLength(2);
      expect(commitsUnder(CORRECTED)).toEqual(['b1', 'b2', 'b3']);
    });

    it('starts where nobody can answer, and says where the runs are', async () => {
      const { starts, said } = await settle('nobody');

      expect(starts).toBe(true);
      expect(said).toMatch(new RegExp(`This run is kept under ${FORMER}, and runs stay under ${CORRECTED}`));
    });
  });

  it('does not start where nobody can answer, says where to, and changes nothing', async () => {
    const { starts, said } = await settle('nobody');

    expect(starts).toBe(false);
    expect(said).toMatch(new RegExp(`${FORMER} to ${CORRECTED}.*in a terminal`));
    expect(commitsUnder(FORMER)).toEqual(['b1', 'b2', 'b3']);
  });

  it.each([
    ['plays part of the suite', { targets: ['features/a.feature'] }],
    ['is played by a CI', { env: { CI: 'true' } }],
    ['keeps no history', { env: { SEMANTIC_CUCUMBER_NO_REGISTRY: '1' } }],
  ])('starts unasked when it %s: it joins no history of the machine', async (_case, run) => {
    expect((await settle('nobody', run)).starts).toBe(true);
  });
});

describe('a run in a suite that bears the id of another suite of its repository', () => {
  beforeEach(() => {
    repositoryAt(BILLING);
    keepRuns(FORMER, BILLING, ['o1', 'o2']);
    store.describe({ id: FORMER, name: 'Orders', repository: BILLING, pathInRepository: 'orders' });
    declare(FORMER);
  });

  it('asks before it plays, both folders shown, and gives it an id of its own', async () => {
    const { starts, asked } = await settle(['It is another project', true]);

    expect(starts).toBe(true);
    expect(asked[0]).toMatch(/folder orders/);
    expect(JSON.parse(configuration()).project.id).not.toBe(FORMER);
    expect(commitsUnder(FORMER)).toEqual(['o1', 'o2']);
  });

  it('does not start where nobody can answer, and changes nothing', async () => {
    const { starts, said } = await settle('nobody');

    expect(starts).toBe(false);
    expect(said).toContain('in a terminal');
    expect(JSON.parse(configuration()).project.id).toBe(FORMER);
  });

  it('accepts the folder when it is the same suite, moved, and does not ask again', async () => {
    expect((await settle(['It is the same project', true])).starts).toBe(true);

    expect((await settle([])).starts).toBe(true);
  });
});

describe('a run in a project that bears the id of a project at another address', () => {
  beforeEach(() => {
    keepRuns(FORMER, ORDERS, ['o1', 'o2']);
    repositoryAt(BILLING);
    declare(FORMER);
  });

  it('gives it an id of its own when it is another project, the runs of the other left as they are', async () => {
    const { starts, asked } = await settle(['It is another project', true]);

    expect(starts).toBe(true);
    expect(asked[0]).toMatch(new RegExp(`${BILLING}[^]*Orders[^]*${ORDERS}`));
    const written = JSON.parse(configuration()).project;
    expect(written).toEqual({ id: expect.stringMatching(/^[a-z][a-z0-9]{11}$/), name: 'Billing' });
    expect(asked[1]).toContain(written.id);
    expect(commitsUnder(FORMER)).toEqual(['o1', 'o2']);
  });

  it('writes the id in a project that declared none, whose package has the name of the other', async () => {
    fs.rmSync(path.join(project, 'semantic-cucumber.json'));
    keepRuns('billing', ORDERS, ['o1']);

    await settle(['It is another project', true]);

    expect(JSON.parse(configuration())).toEqual({ project: { id: expect.stringMatching(/^[a-z][a-z0-9]{11}$/), name: 'billing' } });
  });

  it('accepts its address when it is the same project, no file changed, and does not ask again', async () => {
    const before = configuration();

    expect((await settle(['It is the same project', true])).starts).toBe(true);

    expect(configuration()).toBe(before);
    expect((await settle([])).starts).toBe(true);
  });

  it('asks too when it has no address, its first commit being another, and does not ask again', async () => {
    store.describe({ id: FORMER, name: 'Orders', repository: ORDERS, roots: ['r1'] });
    inGit('remote', 'remove', 'origin');

    const { asked } = await settle(['It is the same project', true]);

    expect(asked[0]).toContain('no address');
    expect(asked[1]).toContain('The first commits of Billing are added');

    expect((await settle([])).starts).toBe(true);
  });

  it('asks nothing of runs this machine never played, though a part of the suite was played here', async () => {
    fs.rmSync(path.join(store.folderOf(FORMER), 'history'), { recursive: true });
    store.history.record(FORMER, snapshot({}, { commit: 'o9', branch: 'main' }));
    registry.record({ path: project, name: 'billing', at: new Date(0), run: { at: new Date(0), partial: true } });

    expect((await settle(['It is another project', true])).starts).toBe(true);

    expect(commitsUnder(FORMER)).toEqual(['o9']);
  });

  it('asks at once which runs are its own when it was played here before being told apart', async () => {
    registry.record({ path: project, name: 'billing', at: new Date(0), run: { at: new Date(0) } });

    await settle(['It is another project', true, ['subject of o2'], true]);

    expect(commitsUnder(FORMER)).toEqual(['o1']);
    expect(commitsUnder(JSON.parse(configuration()).project.id)).toEqual(['o2']);
  });
});
