import { describe, expect, it } from 'vitest';
import type { UseCaseSheet } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet';
import { useCaseSheetScreenOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet-view';


const row = (over: Partial<UseCaseSheet['cases'][number]>): UseCaseSheet['cases'][number] => ({ kind: 'nominal', byEvent: false, status: 'covered', tone: '', outcomes: [], facts: [], authentications: [], scenarios: 0, ...over });

const sheet: UseCaseSheet = {
  domain: 'order_desk',
  name: 'Place an order',
  constant: 'PLACE_ORDER',
  figures: { scenarios: 4, coveredCases: 3, expectedCases: 5, split: { scored: [{ key: 'action.figure.covered', params: { count: 3 } }, { key: 'action.figure.missing', params: { count: 2 } }], leftOut: [{ key: 'action.figure.notApplicable', params: { count: 2 } }] }, dependencies: { tested: 1, owed: 2 } },
  cases: [
    row({ trigger: { name: 'by the web', routes: ['POST /orders', 'PUT /orders/{id}'] }, kind: 'nominal', status: 'covered', outcomes: [{ code: '201', tone: 'ok' }], facts: ['stock is enough'], authentications: ['customer'], scenarios: 2 }),
    row({ kind: 'notFound', status: 'notApplicableNotFound', tone: 'obs' }),
    row({ kind: 'forbidden', status: 'notApplicableAccess', tone: 'obs' }),
    row({ kind: 'badRequest', status: 'observed', tone: 'obs', outcomes: [{ code: '400', tone: 'caution' }], scenarios: 1 }),
    row({ kind: 'serverError', status: 'failed', tone: 'row-miss' }),
    row({ kind: 'tooManyRequests', status: 'notPlayed', stack: 'postgres + kafka', tone: 'row-miss' }),
    row({ kind: 'businessRefusal', status: 'notPlayed', tone: 'row-miss' }),
    row({ kind: 'forbidden', status: 'notPlayed', ways: ['the legacy route'], stack: 'postgres + kafka', tone: 'row-miss' }),
    row({ kind: 'unauthenticated', status: 'untested', tone: 'row-miss' }),
    row({ kind: 'inputDown', byEvent: true, status: 'covered' }),
  ],
  dependencies: {
    summary: { tested: 1, owed: 2 },
    entries: [
      { failure: 'tested', system: 'stock-api', role: 'read', ops: ['reserve', 'release'] },
      { failure: 'missed', system: 'ledger', role: 'read-written', ops: ['post'] },
      { failure: 'unverified', system: 'mailer', ops: ['send'] },
      { failure: 'untested', system: 'audit', role: 'written', ops: [] },
    ],
  },
  rights: [
    { actor: 'customer', mark: 'allowed' },
    { actor: 'visitor', mark: 'unauthenticated' },
    { actor: 'clerk', mark: 'forbidden', cause: 'rights.cause.role' },
  ],
  contexts: [
    { actor: 'customer', roles: ['manager'], access: ['the shop {shop}'], resourceScope: [], relation: 'inScope', outcomes: [{ code: '200', tone: 'ok', verdict: 'covers' }, { code: '200', tone: 'ok', verdict: 'possibleLeak' }] },
    { actor: 'customer', roles: [], access: ['the shop {shop}'], resourceScope: ['the order {order:int}'], relation: 'outOfScope', outcomes: [{ code: '404', tone: 'caution', verdict: 'outOfScope' }, { code: '200', tone: 'ok', verdict: 'neutralised' }] },
    { actor: 'customer', roles: [], access: [], resourceScope: [], empty: 'noRole', outcomes: [{ code: '403', tone: 'caution', verdict: 'role' }, { code: '200', tone: 'ok', verdict: 'unmeasured' }, { code: '409', tone: 'caution', verdict: 'inconclusive' }] },
    { actor: 'customer', roles: [], access: [], resourceScope: [], empty: 'dash', outcomes: [{ code: '403', tone: 'caution', verdict: 'forbidden' }] },
  ],
  effects: [
    { family: 'database', label: 'Database', system: 'db:orders', generic: true },
    { family: 'mail', label: 'Order receipt', system: 'mail:outbox', generic: false },
    { family: 'queue', label: 'Real-time push', system: 'push:orders', generic: false },
  ],
  genericNote: true,
  undeclared: { tables: [{ database: 'orders', table: 'audit_log' }], calls: [{ method: 'GET', path: '/rates' }] },
  unverified: { authentication: [], afterOpening: [{ method: 'GET', path: '/inbox' }], duringLoading: [{ method: 'GET', path: '/flags' }, { method: 'GET', path: '/banners' }] },
};

describe('the sheet of a use case, said', () => {
  it('heads the sheet with its domain, its name and its constant, or asks to name it', () => {
    const head = (shown: UseCaseSheet) => {
      const screen = useCaseSheetScreenOf(shown);
      return { name: screen.name, eyebrow: screen.eyebrow, meta: screen.meta };
    };
    const { constant: _constant, ...unnamed } = sheet;
    expect([head(sheet), head({ ...unnamed, domain: '—' })]).toEqual([
  { name: 'Place an order', eyebrow: { key: 'action.dialog.eyebrow', params: { domain: 'Order desk' } }, meta: { constant: 'PLACE_ORDER' } },
  { name: 'Place an order', eyebrow: { key: 'action.dialog.eyebrow', params: { domain: { key: 'events.noDomain' } } }, meta: { badge: { key: 'action.toName' } } },
]);
  });

  it('says its figures, the detail of the cases figure, and its dependencies figure', () => {
    const { split: _split, dependencies: _dependencies, ...plain } = sheet.figures;
    expect([useCaseSheetScreenOf(sheet).figures, useCaseSheetScreenOf({ ...sheet, figures: plain }).figures]).toEqual([
  [
    { value: '4', label: { key: 'systems.stat.scenarios', params: { count: 4 } } },
    {
      value: '3 / 5',
      label: { key: 'events.figure.cases' },
      split: {
        scored: { list: [{ key: 'action.figure.covered', params: { count: 3 } }, { key: 'action.figure.missing', params: { count: 2 } }], as: 'dots' },
        leftOut: { key: 'action.figure.leftOut', params: { cases: { list: [{ key: 'action.figure.notApplicable', params: { count: 2 } }], as: 'comma' } } },
      },
    },
    { value: '1 / 2', label: { key: 'action.figure.dependencies' } },
  ],
  [
    { value: '4', label: { key: 'systems.stat.scenarios', params: { count: 4 } } },
    { value: '3 / 5', label: { key: 'events.figure.cases' } },
  ],
]);
  });

  it('says each row of cases: its trigger, its case, its status, its codes, its context and its scenarios', () => {
    expect(useCaseSheetScreenOf(sheet).cases).toEqual([
  {
    trigger: { name: 'by the web', routes: { list: ['POST /orders', 'PUT /orders/{id}'], as: 'dots' } },
    tone: '',
    label: { key: 'case.nominal' },
    status: { tone: 'ok', text: { key: 'common.covered' } },
    outcomes: [{ code: '201', tone: 'ok' }],
    facts: ['stock is enough'],
    authentications: ['customer'],
    scenarios: '2',
  },
  {
    tone: 'obs',
    label: { key: 'case.notFound' },
    status: { tone: 'muted', text: { key: 'case.notApplicable' }, hint: { key: 'case.notApplicableHint' } },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  },
  {
    tone: 'obs',
    label: { key: 'case.forbidden' },
    status: { tone: 'muted', text: { key: 'case.notApplicable' }, hint: { key: 'case.notApplicableAccessHint' } },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  },
  {
    tone: 'obs',
    label: { key: 'case.badRequest' },
    status: { tone: 'muted', text: { key: 'action.observed' } },
    outcomes: [{ code: '400', tone: 'caution' }],
    facts: [],
    authentications: [],
    scenarios: '1',
  },
  {
    tone: 'row-miss',
    label: { key: 'case.serverError' },
    status: { tone: 'amb', text: { key: 'case.writtenFailed' }, hint: { key: 'case.writtenUnprovenHint' } },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  },
  {
    tone: 'row-miss',
    label: { key: 'case.tooManyRequests' },
    status: { tone: 'amb', text: { key: 'case.writtenNotPlayed', params: { stack: 'postgres + kafka' } }, hint: { key: 'case.writtenUnprovenHint' } },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  },
  {
    tone: 'row-miss',
    label: { key: 'case.businessRefusal' },
    status: { tone: 'amb', text: { key: 'case.writtenNotPlayedHere' }, hint: { key: 'case.writtenUnprovenHint' } },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  },
  {
    tone: 'row-miss',
    label: { key: 'case.forbidden' },
    status: {
      tone: 'amb',
      text: { key: 'case.writtenNotPlayedThrough', params: { ways: { list: ['the legacy route'], as: 'and' } } },
      hint: { key: 'case.writtenNotPlayedThroughHint' },
    },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  },
  {
    tone: 'row-miss',
    label: { key: 'case.unauthenticated' },
    status: { tone: 'miss', text: { key: 'common.untested' } },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  },
  {
    tone: '',
    label: { key: 'action.case.withEvent', params: { case: { key: 'case.inputDown' } } },
    status: { tone: 'ok', text: { key: 'common.covered' } },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  },
]);
  });

  // The end of the run names the dependencies never tested with their system down: the sheet may not say them covered.
  it('says its dependencies covered once every outage owed is tested, tested in part before, not tested with none', () => {
    const pillOf = (tested: number, owed: number) => useCaseSheetScreenOf({ ...sheet, dependencies: { ...sheet.dependencies!, summary: { tested, owed } } }).dependencies?.summary?.covered;

    expect([pillOf(3, 3), pillOf(1, 3), pillOf(0, 3)]).toEqual([
      { tone: 'ok', text: { key: 'common.covered' } },
      { tone: 'amb', text: { key: 'common.partlyTested' } },
      { tone: 'miss', text: { key: 'common.untested' } },
    ]);
  });

  it('says its dependencies, their summary, and none without one', () => {
    const { dependencies: _dependencies, ...without } = sheet;
    expect([useCaseSheetScreenOf(sheet).dependencies, useCaseSheetScreenOf({ ...sheet, dependencies: { entries: sheet.dependencies!.entries.slice(0, 1) } }).dependencies, useCaseSheetScreenOf(without).dependencies]).toEqual([
  {
    summary: {
      covered: { tone: 'amb', text: { key: 'common.partlyTested' } },
      said: { key: 'action.dependencySummary', params: { tested: 1, total: 2 } },
    },
    entries: [
      { failure: { tone: 'ok', text: { key: 'action.failureTested' } }, system: 'stock-api', role: { key: 'action.role.read' }, ops: { list: ['reserve', 'release'], as: 'comma' } },
      { failure: { tone: 'amb', text: { key: 'action.failureNeverMet' } }, system: 'ledger', role: { key: 'action.role.readWritten' }, ops: { list: ['post'], as: 'comma' } },
      { failure: { tone: 'muted', text: { key: 'action.failureUnverified' } }, system: 'mailer', role: null, ops: { list: ['send'], as: 'comma' } },
      { failure: { tone: 'miss', text: { key: 'action.untestedLower' } }, system: 'audit', role: { key: 'action.role.written' }, ops: { list: [], as: 'comma' } },
    ],
  },
  {
    summary: null,
    entries: [
      { failure: { tone: 'ok', text: { key: 'action.failureTested' } }, system: 'stock-api', role: { key: 'action.role.read' }, ops: { list: ['reserve', 'release'], as: 'comma' } },
    ],
  },
  null,
]);
  });

  it('explains each verdict beyond the scope as a read when the use case only reads', () => {
    const hints = useCaseSheetScreenOf({ ...sheet, readOnly: true }).contexts?.flatMap((context) => context.outcomes.map((outcome) => outcome.verdict.hint?.key));

    expect(hints).toEqual(expect.arrayContaining(['context.leakHint.read', 'context.neutralisedHint.read', 'context.unmeasuredHint.read', 'context.inconclusiveHint']));
    expect(hints).not.toEqual(expect.arrayContaining(['context.leakHint.write']));
  });

  it('says its rights and its contexts, each verdict with its tone and each scope under the label of its side', () => {
    const screen = useCaseSheetScreenOf(sheet);
    expect({ rights: screen.rights, contexts: screen.contexts }).toEqual({
  rights: [
    { actor: 'customer', mark: 'allowed', glyph: '✓', said: { key: 'grant.allowed' } },
    { actor: 'visitor', mark: 'unauthenticated', glyph: '🔑', said: { key: 'grant.unauthenticated' } },
    { actor: 'clerk', mark: 'forbidden', glyph: '🔒', said: { key: 'grant.withCause', params: { grant: { key: 'grant.forbidden' }, cause: { key: 'rights.cause.role' } } } },
  ],
  contexts: [
    {
      actor: 'customer',
      roles: ['manager'],
      scopes: [{ key: 'context.accessLimitedTo', params: { phrase: 'the shop ‹shop›' } }],
      relation: { key: 'context.withinScope' },
      empty: null,
      outcomes: [
        { code: '200', tone: 'ok', verdict: { tone: 'ok', text: { key: 'context.covers' } } },
        { code: '200', tone: 'ok', verdict: { tone: 'leak', text: { key: 'context.leak' }, hint: { key: 'context.leakHint.write' } } },
      ],
    },
    {
      actor: 'customer',
      roles: [],
      scopes: [
        { key: 'context.accessLimitedTo', params: { phrase: 'the shop ‹shop›' } },
        { key: 'context.resource', params: { phrase: 'the order ‹order›' } },
      ],
      relation: { key: 'context.beyondScope' },
      empty: null,
      outcomes: [
        { code: '404', tone: 'caution', verdict: { tone: 'scope', text: { key: 'context.outOfScope' } } },
        { code: '200', tone: 'ok', verdict: { tone: 'neu', text: { key: 'grant.neutralised' }, hint: { key: 'context.neutralisedHint.write' } } },
      ],
    },
    {
      actor: 'customer',
      roles: [],
      scopes: [],
      relation: null,
      empty: { key: 'context.noRole' },
      outcomes: [
        { code: '403', tone: 'caution', verdict: { tone: 'role', text: { key: 'context.role' } } },
        { code: '200', tone: 'ok', verdict: { tone: 'unk', text: { key: 'grant.unmeasured' }, hint: { key: 'context.unmeasuredHint.write' } } },
        { code: '409', tone: 'caution', verdict: { tone: 'unk', text: { key: 'grant.inconclusive' }, hint: { key: 'context.inconclusiveHint' } } },
      ],
    },
    {
      actor: 'customer',
      roles: [],
      scopes: [],
      relation: null,
      empty: 'dash',
      outcomes: [
        { code: '403', tone: 'caution', verdict: { tone: 'unk', text: { key: 'grant.forbidden' } } },
      ],
    },
  ],
});
  });

  it('counts in the title each route once, though the scenarios saw it at two moments', () => {
    const seenTwice = { ...sheet, unverified: { authentication: [], afterOpening: [{ method: 'GET', path: '/flags' }], duringLoading: [{ method: 'GET', path: '/flags' }, { method: 'GET', path: '/banners' }] } } as UseCaseSheet;

    expect(useCaseSheetScreenOf(seenTwice).unverified?.title).toEqual({ key: 'unverified.title', params: { count: 2 } });
  });

  it('says apart, under their count and by kind, what its scenarios observed without verifying it', () => {
    const { unverified: _unverified, ...without } = sheet;
    expect([useCaseSheetScreenOf(sheet).unverified, useCaseSheetScreenOf(without as UseCaseSheet).unverified]).toEqual([
      {
        title: { key: 'unverified.title', params: { count: 3 } },
        why: { key: 'unverified.why' },
        groups: [
          { label: { key: 'unverified.afterOpening' }, routes: ['GET /inbox'] },
          { label: { key: 'unverified.duringLoading' }, routes: ['GET /flags', 'GET /banners'] },
        ],
      },
      null,
    ]);
  });

  it('says its effects with their note, and what its scenarios touched undeclared', () => {
    const screen = useCaseSheetScreenOf(sheet);
    const { undeclared: _undeclared, ...declared } = sheet;
    expect({ effects: screen.effects, genericNote: screen.genericNote, undeclared: screen.undeclared, none: [useCaseSheetScreenOf({ ...declared, genericNote: false, contexts: undefined } as UseCaseSheet)].map((each) => ({ genericNote: each.genericNote, undeclared: each.undeclared, contexts: each.contexts })) }).toEqual({
  effects: [
    { family: 'database', label: { key: 'family.database' }, generic: true, system: 'db:orders', nature: { key: 'family.database' } },
    { family: 'mail', label: 'Order receipt', generic: false, system: 'mail:outbox', nature: { key: 'family.mail' } },
    { family: 'queue', label: { key: 'family.push' }, generic: false, system: 'push:orders', nature: 'queue' },
  ],
  genericNote: { key: 'action.genericNote' },
  undeclared: {
    tables: [{ table: 'audit_log', database: 'orders', said: { key: 'action.undeclaredTable' } }],
    calls: [{ route: 'GET /rates', said: { key: 'action.undeclaredCall' } }],
  },
  none: [{ genericNote: null, undeclared: null, contexts: null }],
});
  });
});
