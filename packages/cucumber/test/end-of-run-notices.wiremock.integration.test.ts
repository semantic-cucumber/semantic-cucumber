import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { packageBin } from './fixtures/package-bin';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const PROJECTS = path.join(here, '.end-of-run');
// A running WireMock (`docker run -p 18089:8080 wiremock/wiremock`), named by WIREMOCK_URL: the mocks' part needs one.
// Named `.wiremock.` to run one file after another: each empties the journal the others read.
const wiremock = process.env['WIREMOCK_URL'];
// The engine and the service of the SQLite example: a database that moves in process, without a container.
const EXAMPLE = '../../../../../../examples/sqlite-engine';

const FEATURE = `Feature: Borrow a book

  Background:
    Given Alice is a member

  Scenario: The desk checks the loan it recorded
    When Alice borrows "Dune"
    Then Alice receives 201
    And a loan of "Dune" is recorded for Alice

  Scenario: Nobody checks the loan the desk recorded
    When Alice borrows "Hyperion"
    Then Alice receives 201
`;

const INIT = `import { initSemantics } from '../../../../src/index';
import { back } from '@semantic-cucumber/system';
import { sqlite, sqlitePathOf } from '${EXAMPLE}/test/integration/semantics/systems/engines/sqlite';
import { Library } from '${EXAMPLE}/service/library';
import { Member } from './member';

const databaseUrl = process.env['DATABASE_URL']!;
const library = new Library(sqlitePathOf(databaseUrl));
const service = back({ send: async (request) => ({ headers: {}, ...(await library.handle(request)) }), extraEngines: [sqlite] }).withDatabase({ url: databaseUrl });
const infra = process.env['WIREMOCK_URL'] === undefined ? service : service.withExternalApis({ mockUrl: process.env['WIREMOCK_URL'] });

initSemantics({ actors: { member: Member }, infra });
`;

const MEMBER = `import { Actors, type Credentials } from '../../../../src/index';

export class Member extends Actors.Human {
  credentials(): Credentials {
    return { headers: { 'X-Member': this.name } };
  }
}
`;

const STEPS = `import { Systems, table } from '@semantic-cucumber/system';
import { Actors, Given, Then, UseCases, When } from '../../../../src/index';
import type { Member } from './member';

type LoanRow = { id: number; book: string; member: string; details: string };

class LibraryDb extends Systems.SqlDatabase.with({ name: 'db:library', tables: { loans: table<LoanRow>('loans', { key: 'id' }) } }) {
  reset(): Promise<void> {
    return this.driver.deleteAll('loans');
  }
}
const libraryDb = LibraryDb.create();

export const borrowBook = UseCases.create({
  description: 'Borrow a book',
  http: { route: { method: 'POST', path: '/loans' }, access: 'authenticated', exec: (http, { book }: { book: string }) => http.call({ body: { book } }) },
});

Given.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => Actors.create(actorName, actorType));
When.ActorPerforms('{actor} borrows {book:string}', ({ actor, book }) => actor.performs(borrowBook, { book }));
Then.HttpStatus('{actor} receives {int}');
Then.Fact('a loan of {book:string} is recorded for {actor}').createdIn(libraryDb.tables.loans, (created, { book, actor }) =>
  created.should.contain({ book, member: actor.name }),
);
`;

// Only where a mock server runs: an external API needs the http driver of the infra.
const CARRIER_STEPS = `import { Operation, Systems } from '@semantic-cucumber/system';
import { Given } from '../../../../src/index';

const carrier = Systems.ExternalApi.create({
  backend: 'carrier',
  name: 'labels',
  operations: { createLabel: Operation.query({ description: 'Create a label', match: { method: 'POST', path: '/labels' } }) },
});
Given.Fact('the carrier makes labels').applyIn(carrier.createLabel, (createLabel) => createLabel.succeedsWith(200, { id: 'l-1' }));
Given.Fact('the carrier is down').applyIn(carrier.createLabel, (createLabel) => createLabel.unavailable());
`;

const MOCKED_FEATURE = `Feature: Borrow a book while the carrier is mocked

  Background:
    Given Alice is a member

  Scenario: A label is mocked that the desk never asks for
    Given the carrier makes labels
    When Alice borrows "Dune"
    Then Alice receives 201
    And a loan of "Dune" is recorded for Alice

  Scenario: The carrier is put down and the desk never needs it
    Given the carrier is down
    When Alice borrows "Hyperion"
    Then Alice receives 201
    And a loan of "Hyperion" is recorded for Alice
`;

const RETRIED_FEATURE = `Feature: Borrow a book at a desk slow to start

  Background:
    Given Alice is a member

  Scenario: The desk checks the loan once it is ready
    When Alice borrows "Solaris"
    Then Alice is answered once the desk is ready
    And a loan of "Solaris" is recorded for Alice
`;

// Fails its first time only: the scenario's first attempt stops before its check, the second one plays it whole. A
// semantic phrase, or the scenario would not count as migrated and its effects would be left out anyway.
const SLOW_DESK_STEPS = `import { Then } from '../../../../src/index';
import { borrowBook } from './steps';

let started = false;
Then.Result('{actor} is answered once the desk is ready').of(borrowBook, (result) => {
  if (!started) {
    started = true;
    throw new Error('The desk is still starting.');
  }
  result.should.match({ status: 201 });
});
`;

/** A project of its own folder, its feature beside the support files every project shares. */
function writeProject(name: string, feature: string, more: Readonly<Record<string, string>> = {}): string {
  const project = path.join(PROJECTS, name);
  fs.rmSync(project, { recursive: true, force: true });
  fs.mkdirSync(path.join(project, 'features'), { recursive: true });
  fs.mkdirSync(path.join(project, 'support'), { recursive: true });
  fs.writeFileSync(path.join(project, 'features', 'borrow.feature'), feature);
  const support: Readonly<Record<string, string>> = { 'init.ts': INIT, 'member.ts': MEMBER, 'steps.ts': STEPS, ...more };
  for (const [file, source] of Object.entries(support)) {
    fs.writeFileSync(path.join(project, 'support', file), source);
  }
  const relative = path.relative(path.resolve(here, '..'), project);
  fs.writeFileSync(
    path.join(project, 'cucumber.json'),
    JSON.stringify({ default: { paths: [`${relative}/features/**/*.feature`], import: ['init.ts', 'steps.ts', ...Object.keys(more)].map((file) => `${relative}/support/${file}`) } }),
  );
  return relative;
}

/** A project played by Cucumber alone, its own command without the report: what it prints at the end. */
async function playedAlone(project: string, env: Readonly<Record<string, string>> = {}, options: readonly string[] = []): Promise<string> {
  const database = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'end-of-run-')), 'library.db');
  const { WIREMOCK_URL: _wiremock, ...inherited } = process.env;
  const { stdout } = await run(...packageBin('@cucumber/cucumber', 'cucumber-js', ['--config', `${project}/cucumber.json`, ...options]), {
    cwd: path.resolve(here, '..'),
    env: { ...inherited, NODE_OPTIONS: '--import tsx', NO_COLOR: '1', SEMANTIC_CUCUMBER_LOCALE: 'en', DATABASE_URL: `sqlite://${database}`, ...env },
  });
  return stdout;
}

const noticeOf = (printed: string, title: string): string => {
  const at = printed.indexOf(title);
  return at === -1 ? '' : printed.slice(at);
};

describe('the notices at the end of a real run, played by Cucumber alone', () => {
  let printed = '';

  beforeAll(async () => {
    printed = await playedAlone(writeProject('loans', FEATURE));
  }, 120_000);

  it('plays the suite', () => {
    expect(printed).toContain('2 scenarios (2 passed)');
  });

  // The loans are measured by a facet of their table (`createdIn`): a scenario that leaves one unchecked is still said.
  it('says, as the run summary does, the scenario that left an effect none of its phrases checked, and that one only', () => {
    expect(printed).toContain('1 scenario left an effect that no effect phrase checks (for example .createdIn or .updatedIn): Nobody checks the loan the desk recorded\n');
  });

  it('says no mock, nor any dependency put down, where the suite posed none', () => {
    expect([noticeOf(printed, 'set up a stub'), noticeOf(printed, 'put down a dependency'), noticeOf(printed, 'no phrase measures')]).toEqual(['', '', '']);
  });
});

describe.skipIf(wiremock === undefined)('the notices at the end of a real run whose scenarios pose mocks, played by Cucumber alone', () => {
  let printed = '';

  beforeAll(async () => {
    printed = await playedAlone(writeProject('mocks', MOCKED_FEATURE, { 'carrier.ts': CARRIER_STEPS }), { WIREMOCK_URL: wiremock! });
  }, 120_000);

  it('plays the suite', () => {
    expect(printed).toContain('2 scenarios (2 passed)');
  });

  it('says, as the run summary does, the scenario whose stub the service never called', () => {
    expect(printed).toContain('1 scenario set up a stub the service never called, from its setup to the end of the scenario: A label is mocked that the desk never asks for\n');
  });

  it('says, as the run summary does, the scenario that put down a dependency its When never met', () => {
    expect(printed).toContain('1 scenario put down a dependency its When never met: The carrier is put down and the desk never needs it\n');
  });
});

describe('the notices at the end of a real run that plays a scenario again, played by Cucumber alone', () => {
  let printed = '';

  beforeAll(async () => {
    printed = await playedAlone(writeProject('retried', RETRIED_FEATURE, { 'desk.ts': SLOW_DESK_STEPS }), {}, ['--retry', '1']);
  }, 120_000);

  it('plays the scenario again, and counts its last attempt', () => {
    expect(printed).toContain('1 scenario (1 passed)');
  });

  it('says nothing of an effect its discarded attempt left unchecked, its last one having checked it', () => {
    expect(noticeOf(printed, 'left an effect that no effect phrase checks')).toBe('');
  });
});
