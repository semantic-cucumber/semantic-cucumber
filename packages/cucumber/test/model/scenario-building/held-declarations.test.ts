import { describe, expect, it } from 'vitest';
import type { StepDeclaration } from '../../../src/analysis/declarations/step-declarations';
import type { HeldPhrase } from '../../../src/model/facts/run/held-systems';
import { withHeldPhrases } from '../../../src/model/scenario-building/held-declarations';
import { SystemResolver } from '../../../src/model/scenario-building/system-resolver';

const family = { family: 'database', label: 'Database', icon: '🗄️', outbound: false };
const resolver = new SystemResolver(
  [{ name: 'courier:book', description: 'Book', kind: 'command' }],
  [{ variable: 'courier', system: 'courier', view: 'courier', operations: { book: 'courier:book' } }],
  [
    { variable: 'db:audit', system: 'db:audit', ...family },
    { variable: 'db:ledger', system: 'db:ledger', ...family },
    { variable: 'lateDb', system: 'db:late', ...family },
  ],
);

const phraseOf = (declared: Partial<StepDeclaration>): StepDeclaration => ({
  pattern: 'the books are kept',
  source: 'the books are kept',
  role: 'outcome',
  operation: 'Fact',
  file: 'steps/books.steps.ts',
  line: 1,
  ...declared,
});

const heldOf = (declared: Partial<HeldPhrase>): HeldPhrase => ({ phrase: 'the books are kept', operation: 'Fact', facets: [], checks: [], ...declared });

const resolvedWith = (declaration: StepDeclaration, held: HeldPhrase) => withHeldPhrases([declaration], [held], resolver)[0]!;

const audit = { system: 'db:audit', slice: 'lines' };
const ledger = { system: 'db:ledger', slice: 'lines' };

describe('the checks of a phrase whose run holds more than the sources read', () => {
  it('keeps the absence the run says of a check', () => {
    const resolved = resolvedWith(
      phraseOf({ checks: [{ verb: 'createdIn', observes: 'db:audit.tables.lines.created', absent: true }] }),
      heldOf({ checks: [{ verb: 'createdIn', targets: [audit], absent: true }, { verb: 'changedIn', targets: [ledger] }] }),
    );

    expect(resolved.checks?.map(({ verb, absent }) => ({ verb, absent }))).toEqual([
      { verb: 'createdIn', absent: true },
      { verb: 'changedIn', absent: undefined },
    ]);
  });

  it('keeps the form written for a target it names, which would otherwise count twice', () => {
    const written = 'db:audit.tables.lines.created';
    const resolved = resolvedWith(
      phraseOf({ facets: ['db:ledger'], checks: [{ verb: 'createdIn', observes: written }] }),
      heldOf({ facets: [[{ system: 'db:ledger' }], [audit]], checks: [{ verb: 'createdIn', targets: [audit] }, { verb: 'changedIn', targets: [ledger] }] }),
    );

    expect(resolved.checks?.map(({ observes }) => observes)).toEqual([written, ledger]);
    expect(resolved.facets).toEqual(['db:ledger', audit]);
  });

  it('keeps the absence written of a callback the run cannot read', () => {
    const resolved = resolvedWith(
      phraseOf({ checks: [{ verb: 'createdIn', observes: 'db:audit.tables.lines.created', absent: true }] }),
      heldOf({ checks: [{ verb: 'createdIn', targets: [audit] }, { verb: 'changedIn', targets: [ledger] }] }),
    );

    expect(resolved.checks?.[0]?.absent).toBe(true);
  });

  it('keeps the written check of what no view holds', () => {
    const resolved = resolvedWith(
      phraseOf({ checks: [{ verb: 'holdsIn', observes: 'lateDb.tables.lines' }] }),
      heldOf({ checks: [{ verb: 'holdsIn', targets: [] }, { verb: 'changedIn', targets: [ledger] }] }),
    );

    expect(resolved.checks?.map(({ observes }) => observes)).toEqual([{ system: 'db:ledger', slice: 'lines' }, 'lateDb.tables.lines']);
  });

  it('keeps the written facet of what no view holds', () => {
    const resolved = resolvedWith(phraseOf({ facets: ['lateDb'] }), heldOf({ facets: [[], [ledger]] }));

    expect(resolved.facets).toEqual([ledger, 'lateDb']);
  });
});

describe('the mocks of a phrase whose targets the run holds', () => {
  it('keeps as written the one of an operation no held system has', () => {
    const resolved = resolvedWith(
      phraseOf({ facets: ['carrier'], deps: [{ op: 'carrier.cancel', failing: true }] }),
      heldOf({ facets: [[{ system: 'courier' }]] }),
    );

    expect(resolved.deps).toEqual([{ op: 'carrier.cancel', failing: true }]);
  });
});
