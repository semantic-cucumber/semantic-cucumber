import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { runVerdict } from '../../../../src/entry-points/cli/run/run-verdict';
import type { ScenarioStatus } from '../../../../src/model/facts/run/execution';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');
const runs = (...statuses: ScenarioStatus[]) => statuses.map((status, index) => ({ feature: 'features/orders.feature', line: index + 1, scenario: `scenario ${index + 1}`, status }));
const viaLegacy = (played: ReturnType<typeof runs>, status: ScenarioStatus = 'passed') => [
  ...played,
  { ...played[0]!, scenario: `${played[0]!.scenario} · via the legacy route`, status },
];
const REPORT = 'file:///suite/reports/semantic-report.html';

describe('the last line of a run', () => {
  it('says every scenario passed, then gives the one link to the report', () => {
    expect(runVerdict(runs('passed', 'passed', 'passed'), REPORT, en)).toBe(`✔ 3 scenarios passed\nYour report: ${REPORT}`);
  });

  it('names what did not pass, failures first, against the total', () => {
    const played = runs('failed', 'passed', 'undefined', 'failed', ...Array<ScenarioStatus>(10).fill('passed'));

    expect(runVerdict(played, REPORT, en)).toBe(`✖ 2 failed, 1 undefined, of 14 scenarios\nYour report: ${REPORT}`);
  });

  it('names an ambiguous scenario by its status, as the report does', () => {
    expect(runVerdict(runs('passed', 'ambiguous'), REPORT, en)).toBe(`✖ 1 ambiguous, of 2 scenarios\nYour report: ${REPORT}`);
  });

  it('names a pending and a skipped scenario each by its status, as the report does', () => {
    expect(runVerdict(runs('passed', 'skipped', 'pending'), REPORT, en)).toBe(`✖ 1 to do, 1 skipped, of 3 scenarios\nYour report: ${REPORT}`);
  });

  it('passes a run whose only scenarios not passed were skipped, naming them, as Cucumber does', () => {
    expect(runVerdict(runs('passed', 'passed', 'skipped'), REPORT, en)).toBe(`✔ 2 scenarios passed, 1 skipped\nYour report: ${REPORT}`);
    expect(runVerdict(runs('passed', 'passed', 'skipped'), REPORT, fr)).toBe(`✔ 2 scénarios passés, 1 ignoré\nVotre rapport : ${REPORT}`);
  });

  it('passes a run whose scenarios to do were played without strict mode', () => {
    const notStrict = runs('passed', 'pending').map((run) => ({ ...run, notStrict: true as const }));

    expect(runVerdict(notStrict, REPORT, en)).toBe(`✔ 1 scenario passed, 1 to do\nYour report: ${REPORT}`);
  });

  it('counts scenarios as the report does, the executions of their other ways beside', () => {
    expect(runVerdict(viaLegacy(runs('passed', 'passed')), REPORT, en)).toBe(`✔ 2 scenarios passed (3 executions)\nYour report: ${REPORT}`);
    expect(runVerdict(viaLegacy(runs('passed', 'passed')), REPORT, fr)).toBe(`✔ 2 scénarios passés (3 exécutions)\nVotre rapport : ${REPORT}`);
  });

  it('counts a scenario failed when one of its ways failed, as the report does', () => {
    expect(runVerdict(viaLegacy(runs('passed', 'passed'), 'failed'), REPORT, en)).toBe(`✖ 1 failed, of 2 scenarios (3 executions)\nYour report: ${REPORT}`);
  });

  it('speaks the reader’s language', () => {
    expect(runVerdict(runs('failed', 'passed', 'undefined'), REPORT, fr)).toBe(`✖ 1 en échec, 1 non défini, sur 3 scénarios\nVotre rapport : ${REPORT}`);
  });

  it('counts the stacks of a run on every stack before the scenarios', () => {
    expect(runVerdict(runs('passed', 'passed', 'passed', 'passed'), REPORT, en, { stacks: 2 })).toBe(`✔ 2 stacks, 4 scenarios passed\nYour report: ${REPORT}`);
  });
});

describe('the last line of a run Cucumber failed outside its scenarios', () => {
  it('never says the run passed, though no scenario failed', () => {
    expect(runVerdict(runs(), REPORT, en, { succeeded: false })).toBe(
      `✖ the run failed outside its scenarios (see the failed hooks above), 0 scenarios passed\nYour report: ${REPORT}`,
    );
  });

  it('names the failed scenarios first when there are some', () => {
    expect(runVerdict(runs('failed', 'passed'), REPORT, en, { succeeded: false })).toBe(`✖ 1 failed, of 2 scenarios\nYour report: ${REPORT}`);
  });

  it('says a hook failed outside the scenarios after the failed scenarios it names', () => {
    expect(runVerdict(runs('failed', 'passed'), REPORT, en, { succeeded: false, testRunHookFailed: true })).toBe(
      `✖ 1 failed, of 2 scenarios · a hook failed outside the scenarios (see above)\nYour report: ${REPORT}`,
    );
    expect(runVerdict(runs('failed', 'passed'), REPORT, fr, { succeeded: false, testRunHookFailed: true })).toBe(
      `✖ 1 en échec, sur 2 scénarios · un hook a échoué hors des scénarios (voir plus haut)\nVotre rapport : ${REPORT}`,
    );
  });

  it('says it once when no scenario failed', () => {
    expect(runVerdict(runs('passed'), REPORT, en, { succeeded: false, testRunHookFailed: true })).toBe(
      `✖ the run failed outside its scenarios (see the failed hooks above), 1 scenario passed\nYour report: ${REPORT}`,
    );
  });

  it('speaks the reader’s language', () => {
    expect(runVerdict(runs('passed'), REPORT, fr, { succeeded: false })).toBe(
      `✖ le run a échoué hors de ses scénarios (voir les hooks en échec plus haut), 1 scénario passé\nVotre rapport : ${REPORT}`,
    );
  });
});
