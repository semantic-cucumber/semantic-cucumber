import { CATALOGS } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import type { HubView } from '../../../../../src/workspace/sharing/hub-state';
import type { HubPanel } from '../../../../../src/report/pages/shared/hub/hub-offer';
import { exchangeShownOf, hubNewsShownOf, hubScreenOf as hubScreenInKeys, urlCheckOf, writtenFilesOf, type HubScreen, type HubScriptWords } from '../../../../../src/report/pages/shared/hub/hub-view';
import { textsInEnglish } from '../../../texts-in-english';

/** The panel as an English reader reads its texts. */
const hubScreenOf = (...view: Parameters<typeof hubScreenInKeys>): HubScreen => textsInEnglish(hubScreenInKeys(...view)) as HubScreen;

const momentOf = (at: Date) => `at ${at.toISOString().slice(0, 16)}`;
const bare: HubView = { conflicting: false, missing: [] };
const application: HubPanel = { owner: { kind: 'application', name: 'Shop' }, name: 'Shop', view: bare };
const lone: HubPanel = { owner: { kind: 'project', id: 'p1' }, name: 'tools', view: bare, applications: ['Shop', 'Back office'] };

describe("the shared repository's panel, as the server draws it", () => {
  it('offers to share an application without a repository, and asks nothing of what the repository holds', () => {
    expect(hubScreenOf(application, false, momentOf)).toEqual({
  offer: {
    title: 'Take the next step',
    said: 'Put the test results of Shop in your GitLab or GitHub repository, as documentation everyone who works on it can read: the reports of its services, their curves, the map of their exchanges.',
    ci: 'Your CI can then feed this repository each time the tests run in your pipeline.',
    later: 'No, I stay local for now',
    create: 'Create a repository',
  },
  line: null,
  todo: null,
  choose: null,
  create: {
    steps: [
      { label: '1 · Create the repository', current: true },
      { label: '2 · Publish', current: false },
    ],
    title: 'A repository for Shop',
    say: 'Follow these steps in your tool, then paste the repository\'s URL. Nothing leaves your machine before you click Publish.',
    tools: [
      {
        tool: 'gitlab',
        name: 'GitLab',
        steps: [
          { text: 'Create an empty, private project: New project → Create blank project, visibility Private (a README is fine).', note: 'In the team\'s group, so that all its members can reach it. A telling name, such as shop-semantic.' },
          { text: 'If you publish the pages of the report, restrict them: Settings → General → Visibility → Pages: Only project members.', note: 'The reports hold scenario names, routes and real payloads.' },
          { text: 'Copy its SSH URL: Code → Clone with SSH, such as git@gitlab.com:team/shop-semantic.git.', note: 'Your machine must be able to push to it with your SSH key, as to your other repositories.' },
        ],
      },
      {
        tool: 'github',
        name: 'GitHub',
        steps: [
          { text: 'Create an empty, private repository: New repository, Private (a README is fine).', note: 'In the team\'s organisation. A telling name, such as shop-semantic.' },
          { text: 'If you publish the pages of the report, make them private: Settings → Pages, source GitHub Actions, visibility Private.', note: 'Without GitHub Enterprise Cloud, the page of a private repository is public on the internet too.' },
          { text: 'Copy its SSH URL: Code → SSH, such as git@github.com:team/shop-semantic.git.', note: 'Your machine must be able to push to it with your SSH key.' },
        ],
      },
    ],
    label: 'The repository\'s URL',
    url: '',
    note: 'The server checks it can reach it with your git keys, writing nothing there. Empty, the repository is taken out.',
    cancel: 'Cancel',
    verify: 'Check and save',
  },
  saved: {
    steps: [
      { label: '1 · Create the repository', current: false },
      { label: '2 · Publish', current: true },
    ],
    title: 'Repository associated',
    warning: 'Publish sends the reports of the services out of your machine: scenario names, routes, observed payloads. Check that the repository is private.',
    pages: {
      question: CATALOGS.en['hub.pages.question'],
      without: CATALOGS.en['hub.pages.without'],
      withoutSay: CATALOGS.en['hub.pages.withoutSay'],
      with: CATALOGS.en['hub.pages.with'],
      withSay: CATALOGS.en['hub.pages.warning'],
    },
    later: 'Later',
    publish: 'Publish now',
  },
  done: {
    title: 'Published',
    invite: { said: 'Go further: feed this repository from your projects\' pipelines, with the step-by-step guide.', guide: 'Wire the CI' },
    close: 'Close',
  },
});
  });

  it('shows the line of an associated repository, what this machine exchanged with it, the services lacking it, and the publication left', () => {
    const view: HubView = {
      conflicting: false,
      missing: ['orders', 'catalog'],
      url: 'git@gitlab.com:team/shop-results.git',
      publishedAt: new Date('2026-10-30T09:00:00Z'),
      fetchedAt: new Date('2026-10-30T10:30:00Z'),
      pending: 'run',
    };
    const screen = hubScreenOf({ ...application, view }, false, momentOf);
    expect({ offer: screen.offer, line: screen.line, todo: screen.todo, url: screen.create.url, invite: screen.done.invite }).toEqual({
  offer: null,
  line: {
    shared: 'Shared repository',
    url: 'git@gitlab.com:team/shop-results.git',
    change: 'Change',
    guide: 'Wire the CI',
    published: 'published from this machine at 2026-10-30T09:00',
    fetched: 'fetched at 2026-10-30T10:30',
    upToDate: null,
    warning: { said: 'Not declared by orders, catalog yet.', reassociate: 'Write it in their files' },
  },
  todo: {
    fetch: 'Fetch',
    pending: { said: 'New runs are to be published to the repository.', publish: 'Publish' },
  },
  url: 'git@gitlab.com:team/shop-results.git',
  invite: { said: 'Go further: feed this repository from your projects\' pipelines, with the step-by-step guide.', guide: 'Wire the CI' },
});
  });

  it('says a repository up to date, never published, another one declared, and a modified tree offering no publication', () => {
    const declared: HubView = { conflicting: true, missing: ['orders'], url: 'git@x:shop.git' };
    const modified: HubView = { conflicting: false, missing: [], url: 'git@x:shop.git', publishedAt: new Date('2026-10-29T08:00:00Z'), pending: 'modified' };
    const [one, other] = [hubScreenOf({ ...application, view: declared }, false, momentOf), hubScreenOf({ ...application, view: modified }, false, momentOf)];
    expect([one.line, one.todo, other.line, other.todo]).toEqual([
  {
    shared: 'Shared repository',
    url: 'git@x:shop.git',
    change: 'Change',
    guide: 'Wire the CI',
    published: 'not published from this machine yet',
    fetched: null,
    upToDate: 'up to date',
    warning: { said: 'Some services declare another repository: associate one again to set them all.', reassociate: null },
  },
  { fetch: 'Fetch', pending: null },
  {
    shared: 'Shared repository',
    url: 'git@x:shop.git',
    change: 'Change',
    guide: 'Wire the CI',
    published: 'published from this machine at 2026-10-29T08:00',
    fetched: null,
    upToDate: null,
    warning: null,
  },
  { fetch: 'Fetch', pending: { said: 'Last run on a modified tree: commit, run the tests again, then publish.', publish: null } },
]);
  });

  it('asks a project of no application what its repository holds, steps counted from that question', () => {
    const screen = hubScreenOf(lone, false, momentOf);
    expect({ choose: screen.choose, create: screen.create.steps, saved: screen.saved.steps }).toEqual({
  choose: {
    steps: [
      { label: '1 · What the repository holds', current: true },
      { label: '2 · Create the repository', current: false },
      { label: '3 · Publish', current: false },
    ],
    title: 'A repository for tools',
    intro: 'tools belongs to no application. The repository can hold this project alone, or a whole application — a set of microservices tools would be part of.',
    project: 'This project alone',
    projectSay: 'The repository has the shape of an application of this project only: it can become an application\'s later, nothing moved.',
    application: 'A whole application',
    applicationSay: 'tools joins the application first; its other services join it next.',
    placeholder: 'The application\'s name',
    applications: ['Shop', 'Back office'],
    cancel: 'Cancel',
    next: 'Continue',
  },
  create: [
    { label: '1 · What the repository holds', current: false },
    { label: '2 · Create the repository', current: true },
    { label: '3 · Publish', current: false },
  ],
  saved: [
    { label: '1 · What the repository holds', current: false },
    { label: '2 · Create the repository', current: false },
    { label: '3 · Publish', current: true },
  ],
});
  });

  it('shows neither line nor invitation on the page of the guide', () => {
    const screen = hubScreenOf({ ...application, view: { ...bare, url: 'git@x:shop.git' } }, true, momentOf);
    expect({ offer: screen.offer, line: screen.line, todo: screen.todo, done: screen.done }).toEqual({
  offer: null,
  line: null,
  todo: null,
  done: { title: 'Published', invite: null, close: 'Close' },
});
  });
});

const words: HubScriptWords = {
  checking: 'Checking the repository…',
  failed: 'The server could not do it.',
  publishing: { title: 'Publishing', said: 'Publishing the results…', done: 'Published', failed: 'Publishing failed' },
  fetching: { title: 'Fetching', said: 'Fetching the results…', done: 'Fetched', failed: 'Fetching failed' },
  declaring: { title: 'Associating', said: 'Writing the repository in the services…', done: 'Repository associated', failed: 'Association failed' },
  files: ['1 file written', '2 files written'],
  removed: ['1 file cleared', '2 files cleared'],
  pushed: ['1 project published to {url}', '2 projects published to {url}'],
  pushedAlone: ['1 project published alone to {url}', '2 projects published alone to {url}'],
  pages: { warning: 'Anyone may read the pages.', unserved: 'No job serves them.', undecided: 'Nobody chose the pages.', declined: 'The refusal is kept.', left: 'Old pages stay.' },
  unchanged: 'Nothing new to publish to {url}',
  added: ['1 run added from {url}', '2 runs added from {url}'],
  nothingNew: 'Nothing new in {url}',
  news: { new: 'The repository holds news.', first: 'The repository holds results.', more: ['1 more', '2 more'], less: 'less' },
};

describe("what the panel's script says", () => {
  it('tells the news of the repository, five changes folding one line behind the button', () => {
    const cases = [
      { project: 'orders', moves: [{ said: '+2 cases' }, { said: 'cases −3 pts', down: true }, { said: '+1 route' }] },
      { project: 'catalog', moves: [] },
      { project: 'shipping', moves: [{ said: '+4 cases' }, { said: '+1 scenario' }] },
    ];
    expect(hubNewsShownOf(true, { news: 'new', cases }, 4, words.news)).toEqual({
  text: 'The repository holds news.',
  lines: [
    { name: 'orders', folded: false },
    { said: '+2 cases', down: false, folded: false },
    { said: 'cases −3 pts', down: true, folded: false },
    { said: '+1 route', down: false, folded: false },
    { name: 'catalog' },
    { name: 'shipping', folded: false },
    { said: '+4 cases', down: false, folded: false },
    { said: '+1 scenario', down: false, folded: true },
  ],
  more: '1 more',
  less: 'less',
});
  });

  it('tells no news after a failed request or of a nature it has no word for, and no button when nothing folds', () => {
    expect([
      hubNewsShownOf(false, { news: 'new' }, 4, words.news),
      hubNewsShownOf(true, { news: 'stale' }, 4, words.news),
      hubNewsShownOf(true, { news: 'first' }, 4, words.news),
    ]).toEqual([
  null,
  null,
  { text: 'The repository holds results.', lines: [], more: null, less: 'less' },
]);
  });

  it('counts the files written for a repository, or cleared without one', () => {
    const files = [
      { project: 'orders', file: 'semantic.config.ts' },
      { project: 'catalog', file: 'semantic.config.ts' },
    ];
    expect([writtenFilesOf('git@x:shop.git', files, words), writtenFilesOf('', files.slice(0, 1), words)]).toEqual([
  {
    said: '2 files written',
    files: [
      { project: 'orders', file: 'semantic.config.ts' },
      { project: 'catalog', file: 'semantic.config.ts' },
    ],
  },
  {
    said: '1 file cleared',
    files: [{ project: 'orders', file: 'semantic.config.ts' }],
  },
]);
  });

  it("shows under a refused address git's own words, when the server sent them", () => {
    expect(urlCheckOf({ ok: false, answer: { said: 'No repository at this URL.', detail: 'remote: Repository not found.' } }, words)).toEqual({
      failed: true,
      said: 'No repository at this URL.',
      detail: 'remote: Repository not found.',
    });
  });

  it("shows under a failed exchange git's own words, when the server sent them", () => {
    expect(exchangeShownOf('publish', { ok: false, answer: { said: 'The branch is protected.', detail: 'remote: GitLab: You are not allowed to push code' } }, 'git@x:shop.git', words)).toEqual({
      title: 'Publishing failed',
      state: 'ko',
      said: 'The branch is protected.',
      detail: 'remote: GitLab: You are not allowed to push code',
      files: null,
    });
  });

  it('tells each exchange while it runs, then how it ended, its title saying a failure as its sentence does', () => {
    expect([
      exchangeShownOf('publish', null, 'git@x:shop.git', words),
      exchangeShownOf('publish', { ok: true, answer: { pushed: true, projects: 3, url: 'git@x:shop.git' } }, 'git@x:shop.git', words),
      exchangeShownOf('publish', { ok: false, answer: { said: 'Permission denied' } }, 'git@x:shop.git', words),
      exchangeShownOf('fetch', null, 'git@x:shop.git', words),
      exchangeShownOf('fetch', { ok: true, answer: { added: 0, url: 'git@x:shop.git' } }, 'git@x:shop.git', words),
      exchangeShownOf('fetch', { ok: false, answer: {} }, 'git@x:shop.git', words),
      exchangeShownOf('declare', null, 'git@x:shop.git', words),
      exchangeShownOf('declare', { ok: true, answer: { written: [{ project: 'orders', file: 'semantic.config.ts' }] } }, 'git@x:shop.git', words),
      exchangeShownOf('declare', { ok: false, answer: { said: 'No such repository' } }, 'git@x:shop.git', words),
    ]).toEqual([
  { title: 'Publishing', state: 'busy', said: 'Publishing the results…', files: null },
  { title: 'Published', state: 'ok', said: '3 projects published to git@x:shop.git', files: null },
  { title: 'Publishing failed', state: 'ko', said: 'Permission denied', files: null },
  { title: 'Fetching', state: 'busy', said: 'Fetching the results…', files: null },
  { title: 'Fetched', state: 'ok', said: 'Nothing new in git@x:shop.git', files: null },
  { title: 'Fetching failed', state: 'ko', said: 'The server could not do it.', files: null },
  { title: 'Associating', state: 'busy', said: 'Writing the repository in the services…', files: null },
  {
    title: 'Repository associated',
    state: 'ok',
    said: null,
    files: { said: '1 file written', files: [{ project: 'orders', file: 'semantic.config.ts' }] },
  },
  { title: 'Association failed', state: 'ko', said: 'No such repository', files: null },
]);
  });

  it('says the check of an address while it runs and when it fails, and nothing new once it passes', () => {
    expect([
      urlCheckOf(null, words),
      urlCheckOf({ ok: false, answer: { said: 'Unreachable' } }, words),
      urlCheckOf({ ok: false, answer: {} }, words),
      urlCheckOf({ ok: true, answer: {} }, words),
    ]).toEqual([
  { failed: false, said: 'Checking the repository…' },
  { failed: true, said: 'Unreachable' },
  { failed: true, said: 'The server could not do it.' },
  null,
]);
  });
});
