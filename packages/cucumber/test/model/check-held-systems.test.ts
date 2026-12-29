import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { check, type CheckResult } from '../../src/model/check';
import type { HeldSystems } from '../../src/model/facts/run/held-systems';

let root: string;

const FILES = {
  'features/orders/place.feature': `Feature: Orders

  Scenario: Kept
    Given no carrier can come
    Then the order is kept

  Scenario: Archived
    Then the archive is read

  Scenario: Booked
    Then the pickup is booked

  Scenario: Shown
    Then the toast shows

  Scenario: Posted
    Given no mail can leave
    Then the mail is posted
`,
  'semantics/systems/mail.ts': `import { Systems } from '@semantic-cucumber/system';
export const mailbox = Systems.Mailbox.create({ name: 'mail:outbox' });
`,
  'steps/mail.steps.ts': `import { Given, Then } from '@semantic-cucumber/cucumber';
import { mailbox } from '../semantics/systems/mail';

const box = mailbox;

Given.Fact('no mail can leave').applyIn(mailbox, (mail) => mail.unavailable());
Then.Fact('the mail is posted').sent(box);
`,
  'semantics/systems/orders.ts': `import { Operation, Systems, table } from '@semantic-cucumber/system';
const ORDERS = 'db:orders';
export const orders = Systems.SqlDatabase.create({ name: ORDERS, tables: { lines: table('lines', { key: 'id' }) } });
export const archive = Systems.SqlDatabase.create({ name: 'db:archive', tables: { lines: table('lines', { key: 'id' }) } });
export const courier = Systems.ExternalApi.create({
  name: 'courier',
  operations: { bookPickup: Operation.command({ description: 'Book a pickup', match: { method: 'POST', path: '/pickups' } }) },
});
`,
  'steps/orders.steps.ts': `import { Given, Then } from '@semantic-cucumber/cucumber';
import { courier, orders } from '../semantics/systems/orders';

const carrier = courier;
const lines = orders.tables.lines;
const { bookPickup } = courier;
const toasts = Layout.toasts;

Given.Fact('no carrier can come').applyIn(carrier, (api) => api.bookPickup.unavailable());
Then.Fact('the order is kept').createdIn(lines, (rows) => rows.should.haveCount(1));
Then.Fact('the archive is read').holdsIn(orders, (kept) => kept);
Then.Fact('the pickup is booked').requested(bookPickup);
Then.Fact('the toast shows').shown(toasts);
`,
};

function heldCheck(phrase: string, verb: 'createdIn' | 'holdsIn' | 'requested' | 'shown' | 'sent', targets: HeldSystems['phrases'][number]['checks'][number]['targets']): HeldSystems['phrases'][number] {
  return { phrase, operation: 'Fact', facets: [], checks: [{ verb, targets }] };
}

const HELD: HeldSystems = {
  views: [
    { system: 'db:orders', family: 'database' },
    { system: 'mail:outbox', family: 'mail' },
    { system: 'courier', operations: { bookPickup: { description: 'Book a pickup', kind: 'command', route: { method: 'POST', path: '/pickups' } } } },
  ],
  phrases: [
    { phrase: 'no carrier can come', operation: 'State', facets: [[{ system: 'courier' }]], checks: [] },
    heldCheck('the order is kept', 'createdIn', [{ system: 'db:orders', slice: 'lines' }]),
    heldCheck('the archive is read', 'holdsIn', [{ system: 'db:orders' }]),
    heldCheck('the pickup is booked', 'requested', [{ system: 'courier', operation: 'bookPickup' }]),
    heldCheck('the toast shows', 'shown', []),
    { phrase: 'no mail can leave', operation: 'State', facets: [[{ system: 'mail:outbox' }]], checks: [] },
    heldCheck('the mail is posted', 'sent', [{ system: 'mail:outbox' }]),
  ],
};

let withoutRun: CheckResult;
let withRun: CheckResult;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-held-systems-'));
  for (const [relative, content] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
  withoutRun = check({ root });
  withRun = check({ root, heldSystems: HELD });
});

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const stepSystems = (result: CheckResult, scenario: string): string[] =>
  result.models.find((model) => model.scenario === scenario)?.gherkin?.flatMap((step) => (step.systems ?? []).map((system) => system.key)) ?? [];

describe('a suite analysed with what its run held', () => {
  it('names a table kept in a variable by its view', () => {
    expect(stepSystems(withRun, 'Kept')).toEqual(['courier:bookPickup', 'courier', 'db:orders.lines.created']);
  });

  it('names an operation taken out of its API by the API', () => {
    expect(stepSystems(withRun, 'Booked')).toEqual(['courier:bookPickup']);
  });

  it('keeps a mock set through an alias as a failure of its operation', () => {
    const [kept] = withRun.models;

    expect(kept?.dependencies.filter((dependency) => dependency.failing)).toEqual([expect.objectContaining({ system: 'courier', key: 'courier:bookPickup' })]);
    expect(withoutRun.models[0]?.dependencies.filter((dependency) => dependency.failing)).toEqual([]);
    expect(withRun.unresolvedMocks).toEqual([]);
  });

  it('lists the systems the run built and no variable name read for one', () => {
    const systems = [...new Set(withRun.families.filter((family) => family.family === 'database').map((family) => family.system))];

    expect(systems).toEqual(['db:orders']);
  });

  it('keeps the reading of what no view holds', () => {
    expect(stepSystems(withRun, 'Shown')).toEqual(stepSystems(withoutRun, 'Shown'));
  });

  it('keeps one dependency for a system reached by its name and by an alias', () => {
    const posted = withRun.models.find((model) => model.scenario === 'Posted');

    expect(posted?.dependencies).toEqual([expect.objectContaining({ system: 'mail:outbox', failing: true })]);
  });

  it('states each system family once when the run and the sources agree on it', () => {
    const stated = withRun.families.map((family) => JSON.stringify([family.system, family.variable]));

    expect(stated).toEqual([...new Set(stated)]);
  });

  it('reads the sources alone without a run', () => {
    expect(stepSystems(withoutRun, 'Booked')).toEqual(['bookPickup']);
  });
});
