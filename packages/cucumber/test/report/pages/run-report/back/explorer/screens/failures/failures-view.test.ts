import { describe, expect, it } from 'vitest';
import { failuresScreenOf, offersFailuresView, type FailuresScreen } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/failures/failures-view';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { inEnglish } from '../../../home/in-english';

const scenario = (name: string, feature: string, line: number, domain: string) => ({ scenario: name, feature, line, domain, key: `${feature}:${line}|${name}` });
const model = (runs: Record<string, { status: string; steps?: { text: string; status: string; message?: string }[] }>) =>
  ({
    scenarios: [scenario('Reads the account', 'features/accounts/details.feature', 11, 'accounts'), scenario('Deletes the account', 'features/accounts/delete.feature', 12, 'accounts'), scenario('Signs in', 'features/sign-in/sign-in.feature', 18, '—')],
    execution: { summary: { passed: 1, failed: 2, pending: 0, skipped: 0, other: 0, total: 3, durationMs: 1, scenarios: { passed: 1, failed: 2, other: 0, total: 3 } }, byScenario: runs },
  }) as unknown as ReportModel;

const failing = model({
  'features/accounts/details.feature:11|Reads the account': {
    status: 'failed',
    steps: [
      { text: 'Alice reads the account details', status: 'passed' },
      { text: 'Alice is shown the name "Alice"', status: 'failed', message: 'expected "Alice on postgres" ≠ observed "Alice"' },
    ],
  },
  'features/accounts/delete.feature:12|Deletes the account': { status: 'passed' },
  'features/sign-in/sign-in.feature:18|Signs in': { status: 'failed' },
});

describe('the failures of a run, in the Explorer', () => {
  it('is offered only when a scenario fails the run', () => {
    expect([offersFailuresView(failing.execution), offersFailuresView(model({ 'features/sign-in/sign-in.feature:18|Signs in': { status: 'passed' } }).execution), offersFailuresView(null)]).toEqual([true, false, false]);
  });

  it('counts the failures among the scenarios, and lists each by domain with the step that failed, its message and where it opens', () => {
    const screen = inEnglish(failuresScreenOf(failing)) as FailuresScreen;

    expect(screen.title).toBe('2 scenarios out of 3 fail the run');
    expect(screen.groups.map((group) => [group.domain, group.rows.map((row) => row.name)])).toEqual([
      ['Accounts', ['Reads the account']],
      ['Outside a domain', ['Signs in']],
    ]);
    expect(screen.groups[0]!.rows[0]).toEqual({
      name: 'Reads the account',
      place: 'features/accounts/details.feature:11',
      step: 'Alice is shown the name "Alice"',
      message: 'expected "Alice on postgres" ≠ observed "Alice"',
      href: '#tab=explorer&explore=scenario&scenario=features%2Faccounts%2Fdetails.feature%3A11',
      status: null,
      open: 'Open the scenario',
    });
    expect(screen.groups[1]!.rows[0]).toMatchObject({ step: null, message: null });
  });

  const DETAILS = 'features/accounts/details.feature:11|Reads the account';
  const stoppedByAHook = (kind: 'before' | 'after', ...steps: { text: string; status: string; message?: string }[]) =>
    (inEnglish(failuresScreenOf(model({ [DETAILS]: { status: 'failed', steps, failedHooks: [{ kind, message: 'stopped on purpose' }] } as { status: string } }))) as FailuresScreen).groups[0]!.rows[0]!;

  // Cucumber gives a step without definition its status even when a hook stopped the scenario before it.
  it.each([
    ['before', 'undefined'],
    ['before', 'ambiguous'],
    ['before', 'pending'],
  ] as const)('names the hook that failed %s a step Cucumber says %s', (kind, status) => {
    expect(stoppedByAHook(kind, { text: 'nobody defined this', status })).toMatchObject({ step: kind === 'before' ? 'Before hook' : 'After hook', message: 'stopped on purpose', status: null });
  });

  it.each(['undefined', 'ambiguous', 'pending'])('names the step Cucumber says %s rather than the hook that failed after it, for want of what it left undone', (status) => {
    expect(stoppedByAHook('after', { text: 'nobody defined this', status })).toMatchObject({ step: 'nobody defined this', message: null });
  });

  it('names the hook that failed after a step to do, when the run lets such a step pass', () => {
    const lenient = model({ [DETAILS]: { status: 'failed', steps: [{ text: 'to do', status: 'pending' }], failedHooks: [{ kind: 'after', message: 'stopped on purpose' }] } as { status: string } });
    Object.assign(lenient.execution!.summary, { notStrict: true });

    expect((inEnglish(failuresScreenOf(lenient)) as FailuresScreen).groups[0]!.rows[0]).toMatchObject({ step: 'After hook', message: 'stopped on purpose' });
  });

  it('names the step that failed rather than the hook that failed after it', () => {
    expect(stoppedByAHook('after', { text: 'Alice reads the account details', status: 'failed', message: 'no account' })).toMatchObject({ step: 'Alice reads the account details', message: 'no account' });
  });

  const VARIANT = `${DETAILS} · via the account page`;
  const withAWay = (base: { status: string; steps?: { text: string; status: string; message?: string }[] }) =>
    ({
      ...model({}),
      execution: {
        summary: { passed: 3, failed: 1, pending: 0, skipped: 0, other: 0, total: 4, variants: 1, durationMs: 1, scenarios: { passed: 2, failed: 1, other: 0, total: 3 } },
        byScenario: {
          [DETAILS]: base,
          [VARIANT]: { status: 'failed', steps: [{ text: 'Alice is shown the name "Alice"', status: 'failed', message: 'expected "Alice" ≠ observed ""' }] },
          'features/accounts/delete.feature:12|Deletes the account': { status: 'passed' },
          'features/sign-in/sign-in.feature:18|Signs in': { status: 'passed' },
        },
        variants: { [DETAILS]: [{ way: 'the account page', key: VARIANT, status: 'failed' }] },
      },
    }) as unknown as ReportModel;

  it('lists a scenario whose default way passed and another way failed, names that way, and opens it', () => {
    const screen = inEnglish(failuresScreenOf(withAWay({ status: 'passed' }))) as FailuresScreen;

    expect(screen.title).toBe('1 scenario out of 3 fails the run');
    expect(screen.groups.flatMap((group) => group.rows)).toEqual([
      {
        name: 'Reads the account (via the account page)',
        place: 'features/accounts/details.feature:11',
        step: 'Alice is shown the name "Alice"',
        message: 'expected "Alice" ≠ observed ""',
        href: '#tab=explorer&explore=scenario&scenario=features%2Faccounts%2Fdetails.feature%3A11&way=the+account+page',
        status: null,
        open: 'Open the scenario',
      },
    ]);
  });

  it('lists once a scenario failed by default and through another way, and opens its default way', () => {
    const screen = inEnglish(failuresScreenOf(withAWay({ status: 'failed', steps: [{ text: 'Alice reads the account details', status: 'failed', message: 'timed out' }] }))) as FailuresScreen;

    expect(screen.groups.flatMap((group) => group.rows)).toEqual([
      {
        name: 'Reads the account',
        place: 'features/accounts/details.feature:11',
        step: 'Alice reads the account details',
        message: 'timed out',
        href: '#tab=explorer&explore=scenario&scenario=features%2Faccounts%2Fdetails.feature%3A11',
        status: null,
        open: 'Open the scenario',
      },
    ]);
  });

  const SIGN_IN = 'features/sign-in/sign-in.feature:18|Signs in';
  const stoppedOn = (status: string, notStrict = false) =>
    ({
      ...model({}),
      execution: {
        summary: { passed: 2, failed: 0, pending: 0, skipped: 0, other: 1, total: 3, durationMs: 1, ...(notStrict ? { notStrict: true } : {}), scenarios: { passed: 2, failed: 0, other: 1, byStatus: { [status]: 1 }, total: 3 } },
        byScenario: {
          'features/accounts/details.feature:11|Reads the account': { status: 'passed' },
          'features/accounts/delete.feature:12|Deletes the account': { status: 'passed' },
          [SIGN_IN]: { status, steps: [{ text: 'Alice is a customer', status: 'passed' }, { text: 'Alice signs in', status }, { text: 'Alice is shown her account', status: 'skipped' }] },
        },
      },
    }) as unknown as ReportModel;

  it('lists a scenario that fails the run by an ambiguous step, though none failed, with that step and its status', () => {
    const screen = inEnglish(failuresScreenOf(stoppedOn('ambiguous'))) as FailuresScreen;

    expect(offersFailuresView(stoppedOn('ambiguous').execution)).toBe(true);
    expect(screen.title).toBe('1 scenario out of 3 fails the run');
    expect(screen.groups.flatMap((group) => group.rows)).toEqual([
      { name: 'Signs in', place: 'features/sign-in/sign-in.feature:18', step: 'Alice signs in', message: null, status: 'ambiguous', href: '#tab=explorer&explore=scenario&scenario=features%2Fsign-in%2Fsign-in.feature%3A18', open: 'Open the scenario' },
    ]);
  });

  it('lists a scenario to do only when the run was played in strict mode, as the exit code tells it', () => {
    expect([offersFailuresView(stoppedOn('pending').execution), offersFailuresView(stoppedOn('pending', true).execution)]).toEqual([true, false]);
  });

  it('lists a scenario that fails the run by an undefined step, with that step and its status', () => {
    expect((inEnglish(failuresScreenOf(stoppedOn('undefined'))) as FailuresScreen).groups[0]!.rows[0]).toMatchObject({ step: 'Alice signs in', status: 'undefined' });
  });

  it('shows the first step that stopped the scenario, with its own status, though a later step ended graver', () => {
    const steps = [{ text: 'Alice is a customer', status: 'passed' }, { text: 'Alice signs in', status: 'undefined' }, { text: 'Alice opens her account', status: 'skipped' }, { text: 'Alice is shown her account', status: 'ambiguous' }];
    const stopped = stoppedOn('ambiguous');
    const model = { ...stopped, execution: { ...stopped.execution!, byScenario: { ...stopped.execution!.byScenario, [SIGN_IN]: { status: 'ambiguous', steps } } } } as unknown as ReportModel;

    expect((inEnglish(failuresScreenOf(model)) as FailuresScreen).groups[0]!.rows[0]).toMatchObject({ step: 'Alice signs in', status: 'undefined' });
  });

  it('shows the way that failed rather than a default way to do, in strict mode', () => {
    const base = withAWay({ status: 'pending', steps: [{ text: 'Alice reads the account details', status: 'pending' }] });

    expect((inEnglish(failuresScreenOf(base)) as FailuresScreen).groups.flatMap((group) => group.rows)[0]).toMatchObject({
      name: 'Reads the account (via the account page)',
      step: 'Alice is shown the name "Alice"',
      message: 'expected "Alice" ≠ observed ""',
      status: null,
    });
  });
});
