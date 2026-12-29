import type { PagesOutcome } from '../../../../../src/workspace/sharing/publication/pages-outcome';
import { describe, expect, it } from 'vitest';
import type { HubView } from '../../../../../src/workspace/sharing/hub-state';
import type { HubPanel } from '../../../../../src/report/pages/shared/hub/hub-offer';
import * as keyed from '../../../../../src/report/pages/shared/hub/hub-view';
import { countedSaid, exchangeOutcomeOf, firstHubStepOf, newsLinesOf } from '../../../../../src/report/pages/shared/hub/hub-view';
import { textsInEnglish } from '../../../texts-in-english';

// The parts of the panel as an English reader reads their texts.
const hubBannerOf = (...view: Parameters<typeof keyed.hubBannerOf>) => textsInEnglish(keyed.hubBannerOf(...view));
const hubLineOf = (...view: Parameters<typeof keyed.hubLineOf>) => textsInEnglish(keyed.hubLineOf(...view));
const hubPendingOf = (...view: Parameters<typeof keyed.hubPendingOf>) => textsInEnglish(keyed.hubPendingOf(...view));
const hubStepsOf = (...view: Parameters<typeof keyed.hubStepsOf>) => textsInEnglish(keyed.hubStepsOf(...view));
const momentOf = (at: Date) => `at ${at.toISOString().slice(0, 16)}`;
const bare: HubView = { conflicting: false, missing: [] };
const shared: HubView = { ...bare, url: 'git@x:shop.git' };
const application: HubPanel = { owner: { kind: 'application', name: 'Shop' }, name: 'Shop', view: bare };
const lone: HubPanel = { owner: { kind: 'project', id: 'p1' }, name: 'tools', view: bare, applications: ['Shop'] };

describe('what shows under the title', () => {
  it('offers to share without a repository, shows its line once there is one, and nothing on the guide', () => {
    expect([
      hubBannerOf(application, false),
      hubBannerOf(lone, false),
      hubBannerOf(application, true),
      hubBannerOf({ ...application, view: shared }, false),
      hubBannerOf({ ...application, view: shared }, true),
    ]).toEqual([
      {
        kind: 'offer',
        said: 'Put the test results of Shop in your GitLab or GitHub repository, as documentation everyone who works on it can read: the reports of its services, their curves, the map of their exchanges.',
      },
      {
        kind: 'offer',
        said: 'Put the test results of tools in your GitLab or GitHub repository, as documentation everyone who works on it can read.',
      },
      {
        kind: 'offer',
        said: 'Put the test results of Shop in your GitLab or GitHub repository, as documentation everyone who works on it can read: the reports of its services, their curves, the map of their exchanges.',
      },
      { kind: 'line' },
      { kind: 'nothing' },
    ]);
  });
});

describe('what shows under the title when the address declared is refused', () => {
  it('says which file declares it and that nothing is sent there, and still offers to associate one', () => {
    const refused: HubView = { ...bare, refused: { address: 'git@x:shop;id', names: ['api', 'web'] } };
    expect(hubBannerOf({ ...application, view: refused }, false)).toEqual({
      kind: 'offer',
      said: 'The semantic-cucumber.json of api, web declares the repository "git@x:shop;id", which is not a git address the library accepts. Nothing is sent there. Associate a repository to replace it.',
    });
  });
});

describe("the repository's line", () => {
  it('says what this machine exchanged with it, then what to warn of', () => {
    expect([
      hubLineOf(shared, momentOf),
      hubLineOf({ ...shared, publishedAt: new Date('2026-10-30T09:00:00Z'), fetchedAt: new Date('2026-10-29T08:00:00Z'), pending: 'run' }, momentOf),
      hubLineOf({ ...shared, conflicting: true, missing: ['ledger'] }, momentOf),
      hubLineOf({ ...shared, missing: ['ledger', 'archive'] }, momentOf),
    ]).toEqual([
      { url: 'git@x:shop.git', published: 'not published from this machine yet', upToDate: true },
      {
        url: 'git@x:shop.git',
        published: 'published from this machine at 2026-10-30T09:00',
        fetched: 'fetched at 2026-10-29T08:00',
        upToDate: false,
      },
      {
        url: 'git@x:shop.git',
        published: 'not published from this machine yet',
        upToDate: true,
        warning: { kind: 'conflicting', said: 'Some services declare another repository: associate one again to set them all.' },
      },
      {
        url: 'git@x:shop.git',
        published: 'not published from this machine yet',
        upToDate: true,
        warning: { kind: 'missing', said: 'Not declared by ledger, archive yet.' },
      },
    ]);
  });
});

describe('what is left to publish', () => {
  it('says the publication that waits, and offers it but for a modified tree', () => {
    expect(
      (['first', 'run', 'library', 'modified', undefined] as const).map((pending) => hubPendingOf({ ...shared, ...(pending === undefined ? {} : { pending }) })),
    ).toEqual([
      { said: "This machine's results are not published to the repository yet.", publish: true },
      { said: 'New runs are to be published to the repository.', publish: true },
      { said: 'A new version of semantic-cucumber: pages to update', publish: true },
      { said: 'Last run on a modified tree: commit, run the tests again, then publish.', publish: false },
      undefined,
    ]);
  });
});

describe('the steps of the procedure', () => {
  it('asks a project of no application what the repository gathers first', () => {
    expect([hubStepsOf(true, 0), hubStepsOf(true, 2), hubStepsOf(false, 1), hubStepsOf(false, 2)]).toEqual([
      [
        { label: '1 · What the repository holds', current: true },
        { label: '2 · Create the repository', current: false },
        { label: '3 · Publish', current: false },
      ],
      [
        { label: '1 · What the repository holds', current: false },
        { label: '2 · Create the repository', current: false },
        { label: '3 · Publish', current: true },
      ],
      [
        { label: '1 · Create the repository', current: true },
        { label: '2 · Publish', current: false },
      ],
      [
        { label: '1 · Create the repository', current: false },
        { label: '2 · Publish', current: true },
      ],
    ]);
  });
});

describe("the repository's news", () => {
  const move = (said: string, down?: boolean) => ({ said, ...(down === undefined ? {} : { down }) });

  it('shows the first lines, a name with its first change, and folds the others', () => {
    expect([
      newsLinesOf([], 4),
      newsLinesOf([{ project: 'orders', moves: [move('a'), move('b', true)] }], 4),
      newsLinesOf(
        [
          { project: 'orders', moves: [move('a'), move('b'), move('c')] },
          { project: 'catalog', moves: [move('d'), move('e', true)] },
          { project: 'idle', moves: [] },
          { project: 'shipping', moves: [move('f', false)] },
        ],
        4,
      ),
    ]).toEqual([
      { lines: [], folded: 0 },
      {
        lines: [
          { name: 'orders', folded: false },
          { said: 'a', down: false, folded: false },
          { said: 'b', down: true, folded: false },
        ],
        folded: 0,
      },
      {
        lines: [
          { name: 'orders', folded: false },
          { said: 'a', down: false, folded: false },
          { said: 'b', down: false, folded: false },
          { said: 'c', down: false, folded: false },
          { name: 'catalog', folded: false },
          { said: 'd', down: false, folded: false },
          { said: 'e', down: true, folded: true },
          { name: 'idle' },
          { name: 'shipping', folded: true },
          { said: 'f', down: false, folded: true },
        ],
        folded: 2,
      },
    ]);
  });
});

describe('a count said, and the end of an exchange', () => {
  const words = {
    pushed: ['1 project published to {url}', '2 projects published to {url}'],
    pushedAlone: ['1 project published alone to {url}', '2 projects published alone to {url}'],
    pages: { warning: 'Anyone may read the pages.', unserved: 'No job serves them.', undecided: 'Nobody chose the pages.', declined: 'The refusal is kept.', left: 'Old pages stay.' },
    unchanged: 'nothing new to publish to {url}',
    added: ['1 run added from {url}', '2 runs added from {url}'],
    nothingNew: 'nothing new in {url}',
    failed: 'it failed',
  };

  it('puts the count in the singular or plural form', () => {
    expect([countedSaid(['1 more', '2 more'], 1), countedSaid(['1 more', '2 more'], 7), countedSaid(['1 more', '2 more'], 0)]).toEqual(['1 more', '7 more', '0 more']);
  });

  it('says what became of the pages: put online, for the first time, or kept out while old ones stay', () => {
    const said = (outcome: PagesOutcome, left = false, pushed = true, served = true) => exchangeOutcomeOf('publish', true, { pushed, projects: 1, url: 'x', pages: { outcome, left, served } }, words);

    expect([said('published'), said('first-published'), said('undecided'), said('declined', true), said('declined', true, false), said('published', false, true, false)]).toEqual([
      '1 project published to x',
      '1 project published to x Anyone may read the pages.',
      '1 project published alone to x Nobody chose the pages.',
      '1 project published alone to x Old pages stay.',
      'nothing new to publish to x Old pages stay.',
      '1 project published alone to x',
    ]);
  });

  it('says what a publication or a fetch did, or why it failed', () => {
    expect([
      exchangeOutcomeOf('publish', true, { pushed: true, projects: 3, url: 'git@x:shop.git' }, words),
      exchangeOutcomeOf('publish', true, { pushed: true, projects: 1, url: 'git@x:shop.git' }, words),
      exchangeOutcomeOf('publish', true, { pushed: false, projects: 0, url: 'git@x:shop.git' }, words),
      exchangeOutcomeOf('fetch', true, { added: 2, url: 'git@x:shop.git' }, words),
      exchangeOutcomeOf('fetch', true, { added: 0, url: 'git@x:shop.git' }, words),
      exchangeOutcomeOf('fetch', false, { said: 'refused' }, words),
      exchangeOutcomeOf('publish', false, {}, words),
    ]).toEqual([
      '3 projects published to git@x:shop.git',
      '1 project published to git@x:shop.git',
      'nothing new to publish to git@x:shop.git',
      '2 runs added from git@x:shop.git',
      'nothing new in git@x:shop.git',
      'refused',
      'it failed',
    ]);
  });
});

describe('the first step of the dialog', () => {
  it('asks a project of no application what the repository gathers, until it has one', () => {
    expect([firstHubStepOf(true, false), firstHubStepOf(true, true), firstHubStepOf(false, false), firstHubStepOf(false, true)]).toEqual([
      'hubChoose',
      'hubCreate',
      'hubCreate',
      'hubCreate',
    ]);
  });
});
