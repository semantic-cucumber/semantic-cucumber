import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../src/model/check';
import { refusedByCheck } from '../../../../src/entry-points/cli/check/check-refusals';

const clean = {
  placeholders: { unknown: [], malformed: [], known: [] },
  unreadValues: [],
  accessProblems: [],
  shapeProblems: [],
  misplacedActs: [],
  misplacedActorsImports: [],
  publicIdentityMembers: [],
  duplicateEvents: [],
  unknownFactories: [],
  missingFactories: [],
  unnamedFactories: [],
  unreadEventAddresses: [],
  miswrittenPageRoutes: [],
  sharedPhraseCollisions: [],
  useCaseTagProblems: [],
  triggerProblems: [],
  orphanDomains: [],
  scenarioCollisions: [],
  routeOverlaps: [],
  mountPointProblems: [],
  unknownMountBackends: { unknown: [], declared: [] },
} as unknown as CheckResult;

const tagProblem = (cause: string) => ({ file: 'f.feature', line: 2, scenario: 'S', cause, written: [], candidates: [] });

describe('what check refuses, strict or not', () => {
  it('refuses two external APIs whose routes one call could reach on their shared mock server', () => {
    const routeOverlaps = [{ method: 'POST', path: '/oauth/token', routes: [{ system: 'catalog:products', backend: 'catalog', operation: 'getToken', method: 'POST', path: '/oauth/token', distinguishedByBody: false }, { system: 'payments:refunds', backend: 'payments', operation: 'getToken', method: 'POST', path: '/oauth/token', distinguishedByBody: false }] }];

    expect(refusedByCheck({ ...clean, routeOverlaps } as unknown as CheckResult)).toBe(true);
  });

  it('refuses a mount point the run would refuse: one it cannot use, or one that names no declared backend', () => {
    expect(refusedByCheck({ ...clean, mountPointProblems: [{ kind: 'missingAt', backend: 'catalog' }] } as unknown as CheckResult)).toBe(true);
    expect(refusedByCheck({ ...clean, unknownMountBackends: { unknown: ['catlog'], declared: ['catalog'] } } as unknown as CheckResult)).toBe(true);
  });

  it('refuses nothing in a clean corpus', () => {
    expect(refusedByCheck(clean)).toBe(false);
  });

  it('lets a scenario of an event without @use-case through: incomplete, not wrong', () => {
    expect(refusedByCheck({ ...clean, useCaseTagProblems: [tagProblem('missing')] } as unknown as CheckResult)).toBe(false);
  });

  it.each(['conflict', 'unknown', 'ambiguous', 'notTriggered'])('refuses a @use-case tag that is wrong: %s', (cause) => {
    expect(refusedByCheck({ ...clean, useCaseTagProblems: [tagProblem(cause)] } as unknown as CheckResult)).toBe(true);
  });

  it('refuses a use case of several triggers played without one it reads', () => {
    expect(refusedByCheck({ ...clean, triggerProblems: [{ cause: 'missing' }] } as unknown as CheckResult)).toBe(true);
  });

  // An access the report cannot read would leave it to guess which cases are owed.
  it.each(['missing', 'call', 'unknown', 'unfollowed', 'mixed'])('refuses a use case whose access it cannot read: %s', (cause) => {
    expect(refusedByCheck({ ...clean, accessProblems: [{ cause }] } as unknown as CheckResult)).toBe(true);
  });

  it('refuses an event the run could not shape: no factory declared, or none named among several', () => {
    const event = { file: 'semantics/messages/inventory.ts', line: 3, event: 'OrderConfirmed' };

    expect(refusedByCheck({ ...clean, missingFactories: [event] } as unknown as CheckResult)).toBe(true);
    expect(refusedByCheck({ ...clean, unnamedFactories: [{ ...event, declared: ['json', 'carrier'] }] } as unknown as CheckResult)).toBe(true);
  });

  it('refuses a domain of semantics/ that features/ has not', () => {
    expect(refusedByCheck({ ...clean, orphanDomains: [{ domain: 'housekeeping', directory: 'semantics/domains/housekeeping' }] } as unknown as CheckResult)).toBe(true);
  });

  // The report would merge them into one scenario, the steps of both added up.
  it('refuses two scenarios the report could not tell apart', () => {
    const scenarioCollisions = [{ key: 'orders/list.feature:3|List', features: ['features/profiless/list.feature', 'features/customer/orders/list.feature'] }];

    expect(refusedByCheck({ ...clean, scenarioCollisions } as unknown as CheckResult)).toBe(true);
  });
});
