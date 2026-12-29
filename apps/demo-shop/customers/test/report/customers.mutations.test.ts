import { keptUnder } from '../../../../../tools/report-mutations/kept-values';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runOf } from '../../../../../tools/report-mutations/expectations';
import { reportMutations, type MutationHandle } from '../../../../../tools/report-mutations/report-suite';
import { backWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';
import { holesSheetShown, showsEffect } from '../../../../../tools/report-mutations/holes-screen';

const customers = reportMutations('apps/demo-shop/customers', { stack: 'mysql,kafka' });
const facts = customers.sweep.without.Then.Fact().mutants;
const onTheBus = (mutant: MutationHandle) => mutant.swept?.systems.some((system) => system.startsWith('bus:')) === true;

// The customers' database told to keep its rows from one scenario to the next.
const kept = customers.edited('semantics/domains/accounts/views/customers.db.ts', [
  ["  name: 'db:customers',\n", "  name: 'db:customers',\n  resetEachScenario: false,\n"],
]);

// The project names its own secrets: the e-mail of an account masked, the hash of its password shown.
const named = customers.edited('../../semantic-cucumber.json', [
  ['  "application": "demo-shop",\n', '  "application": "demo-shop",\n  "secrets": { "mask": ["email"], "show": ["password_hash"] },\n'],
]);

// A new account checked against constraints it cannot meet: more than three failed logins, and a password hash written by the author.
const unmetConstraints = customers.edited('steps/accounts.steps.ts', [
  [
    "created.should.contain({ id: ValueIs.present(), email, name, password_hash: ValueIs.present(), status: 'ACTIVE' })",
    "created.should.contain({ id: ValueIs.present(), email, name, failed_logins: ValueIs.greaterThan(3), password_hash: ValueIs.oneOf('not-the-hash'), status: 'ACTIVE' })",
  ],
]);

beforeAll(() => customers.play(), 20 * 60_000);
afterAll(() => customers.cleanUp());

describe('a constraint of ValueIs', () => {
  it('passes on a new account that has an identifier and a password hash, whatever their values', () => {
    expect(customers.scenario('A visitor creates an account')).toPass();
  });

  it('fails a real run when no account meets it, written alike in the console and in the report, a value the author wrote masked', () => {
    const { run } = runOf({ model: unmetConstraints.report, scenario: 'A visitor creates an account' });
    const failure = run.steps?.find((step) => step.status === 'failed')?.message ?? '';

    expect(failure).toContain('failed_logins: ValueIs.greaterThan(3)');
    expect(failure).not.toContain('not-the-hash');
    expect(unmetConstraints.printed.runConsole).toContain('failed_logins: ValueIs.greaterThan(3)');
    expect(unmetConstraints.printed.runConsole).not.toContain('not-the-hash');
  });
});

describe('every fact the suite checks', () => {
  for (const mutant of facts.filter((mutant) => !onTheBus(mutant))) {
    it(`is shown unasserted once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

describe('every status the suite asserts', () => {
  const { mutants } = customers.sweep.without.Then.HttpStatus();

  for (const mutant of mutants) {
    it(`leaves its case uncovered once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

describe('a status no longer asserted', () => {
  const grouped = customers.mutate('A customer deletes the account').without.Then.HttpStatus('Alice receives 204');
  const alone = customers.mutate('A customer deletes the account').without.Then.HttpStatus('Alice receives 204').alone();

  it('leaves its case uncovered in the scenario', () => {
    expect(grouped).toShowWhatItsKindImplies();
  });

  it('costs the report one covered case', () => {
    expect(alone.change((shown) => shown.synthesis.score.coveredCases)).toBe(-1);
  });
});

// The seven cases are those the score of the suite as written says missing, none of them written. The two holes:
// customers announces the deletion of an account on its bus, which no Then of delete-account.feature checks, and a wrong
// password counts a failed sign-in in the customers table (mysql-customer-store.ts:32, the default stack), which no Then of
// sign-in.feature:16 checks. « Choose the default address » covers its nominal case alone and owes three more.
describe('the call to action of the home', () => {
  it('asks to write the missing cases, then to check the unchecked effects, then to test beyond the nominal case', () => {
    expect(backWaysForwardShown(customers.report)).toEqual([
      { kind: 'cases', count: 7 },
      { kind: 'holes', count: 2 },
      { kind: 'shallow', count: 1 },
    ]);
    expect(guidanceItemsShown(customers.report, 'cases')).toEqual([
      { label: 'Add a delivery address', detail: 'unauthenticated' },
      { label: 'Choose the default address', detail: 'unauthenticated, forbidden, resource not found' },
      { label: "Read a customer's account", detail: 'unauthenticated, resource not found' },
      { label: "Read a customer's default address", detail: 'unauthenticated' },
    ]);
    const holes = holesSheetShown(customers.report);
    expect(holes.map((block) => block.useCase).sort()).toEqual(['Delete my account', 'Sign in']);
    expect(showsEffect(holes.find((block) => block.useCase === 'Delete my account')!.effects, 'bus:customers')).toBe(true);
    expect(showsEffect(holes.find((block) => block.useCase === 'Sign in')!.effects, 'db:customers.customers')).toBe(true);
    expect(guidanceItemsShown(customers.report, 'shallow')).toEqual([{ label: 'Choose the default address', detail: null }]);
  });
});

describe('the suite as written', () => {
  it('shows the failed sign-in counter written and never asserted, a hole left on purpose', () => {
    expect(customers.scenario('A wrong password is refused').everywhere()).toShowHole('db:customers.customers'); // the failed sign-in counter, column of the customers table
  });

  it('shows who may do what', () => {
    expect(customers.report).toHaveRight('Delete my account', 'customer', 'allowed'); // Alice receives 204
    expect(customers.report).toHaveRight('Delete my account', 'visitor', 'refused'); // the visitor receives 401
    expect(customers.report).toHaveRight('Create an account', 'visitor', 'allowed'); // the visitor receives 201
  });

  it('lists its actions, and a case it plays beyond those it expects', () => {
    expect(customers.report).toListAction('Create an account');
    // "An e-mail already used is refused": 409, written and passed, though no expected case of a public use case.
    expect(customers.report).toHaveCase('Create an account', 'conflict', 'observed');
  });
});

// The findings of 088: these fail until it fixes them.
describe('what the report once got wrong', () => {
  // The figures the report shows; a change of the lib that moves them says so here.
  it('counts its scenarios, and the cases it covers out of those it expects, with the access rules', () => {
    // 5 account-details + 2 delete-account + 3 delivery-address + 4 sign-in + 4 sign-up + 2 support-access.
    expect(customers.report.corpus.scenarios).toBe(20);
    // Expected and applicable cases only, the access rules applied; a 400 is no expected case:
    // Create an account (public, no path param) 1/1: nominal; its 400 out of the count; unauthenticated, forbidden, notFound n/a.
    // Sign in (login) 2/2: nominal, credentialsRefused covered; 429 is not an expected case.
    // Read my account (authenticated) 2/2: nominal, unauthenticated covered; no forbidden owed, no path param, no notFound.
    // Add a delivery address (authenticated) 1/2: nominal; its 400 out of the count; unauthenticated missing.
    // Choose the default address (restricted, another's address a 404) 1/4: nominal; unauthenticated, forbidden, notFound missing.
    // Delete my account (authenticated) 2/2: nominal, unauthenticated covered.
    // Read a customer's account (restricted) 2/4: nominal, forbidden covered; unauthenticated, notFound missing.
    // Read a customer's default address (restricted) 3/4: nominal, notFound, forbidden covered; unauthenticated missing.
    // Covered 1+2+2+1+1+2+2+3 = 14, expected 1+2+2+2+4+2+4+4 = 21; the 409 conflict is covered but not an expected case.
    expect(customers.everywhere).toShowScore({ coveredCases: 14, totalCases: 21 });
  });

  const deletion = customers.scenario('A customer deletes the account').notFlaky(3).everywhere();

  for (const mutant of facts.filter(onTheBus)) {
    it(`shows "${mutant.removedStep}" unasserted once removed, on every run`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }

  it('does not test support reading a customer that does not exist, a hole left on purpose shown once the action has its name', () => {
    expect(customers.report).toHaveCase("Read a customer's account", 'notFound', 'missing'); // GET /customers/:id has a path param; no 404 scenario
  });

  it("keeps apart two actions whose descriptions hold an apostrophe", () => {
    expect(customers.report).toListAction("Read a customer's account");
    expect(customers.report).toListAction("Read a customer's default address");
  });

  it('expects no unauthenticated or forbidden caller on a public route', () => {
    // Demo-shop declares `access: 'public'` on it, both cases not applicable.
    expect(customers.report).toHaveCase('Create an account', 'unauthenticated', 'n/a');
    expect(customers.report).toHaveCase('Create an account', 'forbidden', 'n/a');
  });

  it('reads the 401 of a wrong password as refused credentials on the login route', () => {
    // Demo-shop declares `access: 'login'` on it; the 401 of a wrong password is credentialsRefused.
    expect(customers.report).toHaveCase('Sign in', 'unauthenticated', 'n/a');
    expect(customers.report).toHaveCase('Sign in', 'forbidden', 'n/a');
    expect(customers.report).toHaveCase('Sign in', 'credentialsRefused', 'covered');
  });

  it('asks to test only partners down, never the database or the bus of the service', () => {
    const ownInfrastructure = customers.report.synthesis.questions.flatMap((question) =>
      question.kind === 'dependency' && ['database', 'cache', 'event'].includes(question.family ?? '') ? [`${question.action} → ${question.system}`] : [],
    );
    expect(ownInfrastructure).toEqual([]);
  });

  it('shows the deletion published and never asserted on every run', () => {
    expect(deletion).toShowHole('bus:customers'); // the CustomerDeleted message, on the bus view bus:customers
  });

  it('measures its HTTP routes against the routes of its OpenAPI', () => {
    const routes = customers.report.http;
    // Every route of openapi.json is sent by a When of a scenario the mysql,kafka stack plays (no tag filter):
    // sign-up.feature:8 POST /customers, sign-in.feature:11 POST /sessions, account-details.feature:11 GET /customers/me,
    // delete-account.feature:12 DELETE /customers/me, account-details.feature:21 POST /customers/me/addresses,
    // account-details.feature:31 its /{addressId}/default, delivery-address.feature:11 GET /delivery-addresses/{email},
    // support-access.feature:12 GET /customers/c-alice, which is {customerId} and not the literal /me.
    expect(routes).toMatchObject({ total: 8, covered: 8, orphans: [] });
    expect(routes?.untested.map((route) => `${route.method} ${route.path}`)).toEqual([]);
  });
});

describe('a dependency says if it is read, written or both', () => {
  it('writes the registration it announces on the bus', () => {
    // sign-up.feature:12 checks CustomerRegistered on bus:customers (neutral agent): an emitting family is written.
    expect(customers.report).toHaveDependency('Create an account', 'bus:customers', { role: 'written' });
  });
});

describe('a view declares itself once', () => {
  const notPassed = (shown: typeof customers.report) =>
    shown.scenarios.filter((entry) => shown.execution?.byScenario[entry.key]?.status !== 'passed').map((entry) => entry.scenario).sort();

  // Neutral agent, from the code alone: Alice's ids are fixed (c-alice) and a deletion only anonymizes her row, so
  // the first scenario that inserts her leaves it, and every later Given or Background inserting her fails on its key.
  it('keeps the rows of a view declared with resetEachScenario: false, and the scenarios that insert them again fail', () => {
    expect(notPassed(kept.report)).toEqual(
      [
        'A customer who is not signed in cannot read the account details',
        'The first delivery address becomes the default one',
        'An address with an invalid postal code is refused',
        'A customer chooses another default address',
        'A customer deletes the account',
        'A visitor cannot delete an account',
        'A service allowed to read addresses gets the default address',
        'A customer without a default address has none to give',
        'A service not allowed to read addresses is refused',
        'A customer signs in with the right password',
        'A wrong password is refused',
        'A locked account refuses even the right password',
        'A deleted account cannot sign in',
        'An e-mail already used is refused',
        'Support reads the account of a customer',
        'A customer cannot read the account of another customer',
      ].sort(),
    );
  });
});

describe('the secrets a run handles', () => {
  // accounts/sign-up.feature:9 and sign-in.feature:9 write these passwords; a sign-in answers with a token.
  const writtenPasswords = ['correct horse', 'another one', 'wrong horse'];
  const jsonWebToken = /eyJ[\w-]+\.eyJ[\w-]+\.[\w-]*/;
  const runFacts = () => {
    const files = fs.readdirSync(customers.asPlayed.reports).filter((name) => name.endsWith('.model.json'));
    return files.map((name) => JSON.stringify((JSON.parse(fs.readFileSync(path.join(customers.asPlayed.reports, name), 'utf8')) as { run: unknown }).run)).join('\n');
  };

  it('writes neither a password sent nor a token received among the facts of the run', () => {
    const facts = runFacts();

    for (const password of writtenPasswords) expect(facts).not.toContain(password);
    expect(facts).not.toMatch(jsonWebToken);
  });

  // accounts/delete-account.feature: an account deleted keeps an empty hash, which tells it was erased and stays shown.
  it('masks the hash of a password in the rows of the customers database', () => {
    const hashes = runFacts().split('\n').flatMap((facts) => keptUnder(JSON.parse(facts), 'password_hash'));

    expect(hashes).toContain('<redacted>');
    expect(hashes.filter((hash) => hash !== '<redacted>' && hash !== '')).toEqual([]);
  });
});

describe('the trace the instrumented service writes', () => {
  // customers/src/passwords.ts stores a password as `scrypt$<salt>$<hash>`, bound to the statement that creates an account.
  customers.scenario('A visitor creates an account').traced();
  const trace = () => fs.readFileSync(path.join(customers.reportsOf('traced-1'), 'sequence.ndjson'), 'utf8');

  it('keeps no hash of a password once the run has read it, the statement that wrote it kept', () => {
    expect(trace()).toContain('INSERT INTO customers');
    expect(trace()).not.toContain('scrypt$');
  });
});

describe('the names of secrets a project declares in semantic-cucumber.json', () => {
  // semantics/domains/accounts/views/customers.db.ts: a row of the customers table holds `email` and `password_hash`,
  // the second never empty for an account that has a password.
  const rowsWritten = () => JSON.stringify(named.report.execution);

  it('have the run mask the value under a name its own rule leaves shown', () => {
    expect(rowsWritten()).toContain(String.raw`\"email\":\"<redacted>\"`);
    expect(rowsWritten()).not.toMatch(/\\"email\\":\\"[^<\\]/);
  });

  it('have the run show the value under a name its own rule masks for the name alone', () => {
    expect(rowsWritten()).toMatch(/\\"password_hash\\":\\"[^<\\]/);
  });
});
