import { describe, expect, it } from 'vitest';
import { LOADED_MARK, copiesOf, copyOf, loadedFiles, probeSnippet } from './probe';
import { DRIVER_MARK, driversVerdict, failureLine, judgeCell, judgeControl, judgeStep, replayVerdict, scenarioCounts, sequenceVerdict, skippedCell, summaryTable } from './verdict';

const loaded = (...files: string[]): string => `${LOADED_MARK}${JSON.stringify(files)}`;
const SYSTEM_ESM = '/cell/node_modules/@semantic-cucumber/system/dist/index.js';
const SYSTEM_CJS = '/cell/node_modules/@semantic-cucumber/system/dist/index.cjs';
const CUCUMBER_ESM = '/cell/node_modules/@semantic-cucumber/cucumber/dist/index.js';
const passed = '3 scenarios (3 passed)\n14 steps (14 passed)';

describe('the probe of a cell', () => {
  it('lists the files every probed process loaded, once each', () => {
    const output = `noise\n${loaded(SYSTEM_ESM, CUCUMBER_ESM)}\n${loaded(SYSTEM_ESM, SYSTEM_CJS)}`;

    expect(loadedFiles(output)).toEqual([SYSTEM_ESM, CUCUMBER_ESM, SYSTEM_CJS]);
  });

  it('counts the two builds of one installed package as one copy, and a nested install as another', () => {
    const nested = '/cell/node_modules/@semantic-cucumber/cucumber/node_modules/@semantic-cucumber/system/dist/index.cjs';

    expect(copyOf(SYSTEM_CJS)).toBe('/cell/node_modules/@semantic-cucumber/system');
    expect(copiesOf('system', [SYSTEM_ESM, SYSTEM_CJS])).toHaveLength(1);
    expect(copiesOf('system', [SYSTEM_ESM, nested])).toHaveLength(2);
  });

  it('runs as ES5 in either build, noting the file it is appended to', () => {
    const snippet = probeSnippet(SYSTEM_CJS);

    expect(() => new Function(snippet)).not.toThrow();
    expect(snippet).toContain(JSON.stringify(SYSTEM_CJS));
  });
});

describe('the scenarios a run reports', () => {
  it('are read from the last summary Cucumber printed', () => {
    expect(scenarioCounts('3 scenarios (3 skipped)\n...\n3 scenarios (2 passed, 1 undefined)')).toEqual({ total: 3, passed: 2, undefined: 1 });
    expect(scenarioCounts('1 scenario (1 passed)')).toEqual({ total: 1, passed: 1, undefined: 0 });
    expect(scenarioCounts('nothing ran')).toBeUndefined();
  });
});

describe('the verdict of a check', () => {
  it('fails a command that exits in error, with the error it named', () => {
    const verdict = judgeStep({ name: 'typecheck', exitCode: 2, output: 'init.ts(4,1): error TS2307: Cannot find module\n    at somewhere' });

    expect(verdict).toEqual({ name: 'typecheck', ok: false, reason: 'exit 2: init.ts(4,1): error TS2307: Cannot find module' });
  });

  it('passes a dry-run that pairs every phrase of the three scenarios', () => {
    expect(judgeStep({ name: 'dry-run', exitCode: 0, output: '3 scenarios (3 skipped)' }).ok).toBe(true);
    expect(judgeStep({ name: 'dry-run', exitCode: 0, output: '3 scenarios (2 skipped, 1 undefined)' }).reason).toBe('1 scenarios with undefined steps');
  });

  it('fails a run that lost scenarios on the way', () => {
    expect(judgeStep({ name: 'run', exitCode: 0, output: '2 scenarios (2 passed)' }).reason).toBe('2 scenarios instead of 3');
  });

  it('fails a Cucumber run that loaded both builds of system, the two copies 050 fears', () => {
    const verdict = judgeStep({ name: 'run', exitCode: 0, output: `${passed}\n${loaded(SYSTEM_ESM, SYSTEM_CJS, CUCUMBER_ESM)}` });

    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain('system loaded twice');
  });

  it('lets semantic-cucumber run load the other build of the same copy, as its report formatter does', () => {
    expect(judgeStep({ name: 'semantic-run', exitCode: 0, output: `${passed}\n${loaded(SYSTEM_CJS, CUCUMBER_ESM, SYSTEM_ESM)}` }).ok).toBe(true);
  });

  it('fails any run that loaded two installed copies of a package', () => {
    const nested = '/cell/node_modules/@semantic-cucumber/cucumber/node_modules/@semantic-cucumber/system/dist/index.js';
    const verdict = judgeStep({ name: 'semantic-run', exitCode: 0, output: `${passed}\n${loaded(SYSTEM_ESM, nested)}` });

    expect(verdict.reason).toContain('2 installed copies of system');
  });
});

describe('two copies that make the run fail', () => {
  it('are named before the error they caused downstream, which names anything but them', () => {
    const output = `Error: Actor "member" (Member) overrides signOut()\n${loaded(SYSTEM_ESM, SYSTEM_CJS)}`;
    const verdict = judgeStep({ name: 'run', exitCode: 1, output });

    expect(verdict.reason).toMatch(/^system loaded twice: .* — then exit 1: Error: Actor "member" \(Member\) overrides signOut\(\)$/);
  });
});

describe('the verdict of a control cell, built with two copies', () => {
  it('passes when the probe caught them', () => {
    const verdict = judgeControl('control', 'two-copies', [{ name: 'run', exitCode: 1, output: loaded(SYSTEM_ESM, SYSTEM_CJS) }]);

    expect(verdict.status).toBe('pass');
    expect(verdict.reason).toBe('the two copies built on purpose caught by run');
  });

  it('fails when they went unseen, even if the run failed for another reason', () => {
    const verdict = judgeControl('control', 'two-copies', [{ name: 'run', exitCode: 1, output: 'Error: boom' }]);

    expect(verdict).toMatchObject({ status: 'fail', reason: 'the two copies built on purpose went unseen' });
  });
});

describe('the verdict of a control cell, built with a client older than its floor', () => {
  const engines = (failure: string): string => `${DRIVER_MARK}${JSON.stringify([{ engine: 'postgres', passed: 0, failures: [failure] }])}`;

  it('passes when the library refused the client in so many words', () => {
    const refused = 'could not start: pg 8.0.0 is installed; semantic-cucumber needs 8.0.3 or later, earlier versions are known not to work with it.';

    expect(judgeControl('old', 'old-client', [{ name: 'drivers', exitCode: 0, output: engines(refused) }]).status).toBe('pass');
  });

  it('fails when the client failed some other way, the hang the refusal is there to prevent', () => {
    const verdict = judgeControl('old', 'old-client', [{ name: 'drivers', exitCode: 0, output: engines('connects: no answer within 60000 ms') }]);

    expect(verdict).toMatchObject({ status: 'fail', reason: 'the client older than its floor went unseen' });
  });

  it('passes when the instrumentation said another SDK held the service, and fails when the sequences only went missing', () => {
    const sequence = (trace: string) => ({ name: 'sequence' as const, exitCode: 0, output: JSON.stringify({ run: { runs: [{ scenario: 'a' }, { scenario: 'b' }, { scenario: 'c' }] } }), trace });

    expect(judgeControl('own', 'own-sdk', [sequence('{"formatVersion":1,"notStarted":"sdk-already-started"}\n')]).status).toBe('pass');
    expect(judgeControl('own', 'own-sdk', [sequence('')])).toMatchObject({ status: 'fail', reason: "the service's own OpenTelemetry SDK went unseen" });
  });
});

describe('the verdict of a cell', () => {
  it('passes when every check passes, and fails on the first that does not', () => {
    const ok = { name: 'typecheck' as const, exitCode: 0, output: '' };
    const broken = { name: 'run' as const, exitCode: 1, output: 'Error: boom' };

    expect(judgeCell('cell', [ok]).status).toBe('pass');
    expect(judgeCell('cell', [ok, broken]).status).toBe('fail');
  });

  it('shows a failed install in its own column, before any check', () => {
    const table = summaryTable([judgeCell('c', [{ name: 'install', exitCode: 1, output: 'ERR_PNPM_IGNORED_BUILDS' }])]);

    expect(table).toContain('| c | FAIL | — | — | — | — | — | — | — | — | fail |');
  });

  it('shows in the table a column per check, and the failures under it', () => {
    const table = summaryTable([
      judgeCell('a', [{ name: 'typecheck', exitCode: 1, output: 'error TS1' }]),
      skippedCell('b', 'Node 26 is not installed'),
    ]);

    expect(table).toContain('| a | ok | — | FAIL | — | — | — | — | — | — | fail |');
    expect(table).toContain('| b | — | — | — | — | — | — | — | — | — | skipped: Node 26 is not installed |');
    expect(table).toContain('- a · typecheck: exit 1: error TS1');
  });
});

describe('the line that says why a command failed', () => {
  it('is the first error, else the last line', () => {
    expect(failureLine('starting\nTypeError: x is not a function\n    at y')).toBe('TypeError: x is not a function');
    expect(failureLine('one\ntwo\n')).toBe('two');
  });

  it('is never the line of the probe', () => {
    expect(failureLine(`Command: run\n${loaded(SYSTEM_ESM)}`)).toBe('Command: run');
  });
});

describe('the verdict of the engines a driver cell checked', () => {
  const engines = (failures: Record<string, string[]>): string =>
    `${DRIVER_MARK}${JSON.stringify(Object.entries(failures).map(([engine, list]) => ({ engine, passed: 3, failures: list })))}`;

  it('passes when every engine passed its whole contract', () => {
    expect(driversVerdict(engines({ mysql: [], kafka: [] })).ok).toBe(true);
  });

  it('names each engine that failed, with its first failure', () => {
    const verdict = driversVerdict(engines({ mysql: [], kafka: ['could not start: Cannot find module', 'later'], redis: ['keys: 2 instead of 3'] }));

    expect(verdict.reason).toBe('kafka (could not start: Cannot find module); redis (keys: 2 instead of 3)');
  });

  it('asks to raise the ceiling when every engine passed with a client newer than tested', () => {
    const warned = 'mysql2 4.0.0 is installed; semantic-cucumber is tested up to mysql2 3.x. It may work.\n';

    expect(driversVerdict(`${warned}${engines({ mysql: [] })}`).reason).toBe(
      'passes with mysql2 4.0.0, newer than tested: raise testedUpTo in packages/system/package.json',
    );
  });

  it('names the failing engine first when a client newer than tested broke it', () => {
    const warned = 'mysql2 4.0.0 is installed; semantic-cucumber is tested up to mysql2 3.x. It may work.\n';

    expect(driversVerdict(`${warned}${engines({ mysql: ['insert: refused'] })}`).reason).toBe('mysql (insert: refused)');
  });

  it('fails a check that wrote no verdict, with the error it named', () => {
    expect(driversVerdict('TypeError: boom').reason).toBe('no verdict written: TypeError: boom');
  });

  it('is what a cell reads from its drivers step', () => {
    expect(judgeStep({ name: 'drivers', exitCode: 0, output: engines({ pg: [] }) }).ok).toBe(true);
  });
});

describe('the verdict of the sequence an otel cell wrote', () => {
  const model = (sequences: readonly (readonly string[])[]): string =>
    JSON.stringify({ run: { runs: sequences.map((categories, index) => ({ scenario: `s${index}`, sequence: { steps: categories.map((category) => ({ category })) } })) } });

  it('passes when every scenario reached the service and one of them its database', () => {
    expect(sequenceVerdict(model([['http.in', 'db', 'db'], ['http.in', 'db'], ['http.in']]))).toEqual({ name: 'sequence', ok: true });
  });

  it('names the scenarios whose request the service never traced', () => {
    expect(sequenceVerdict(model([['http.in', 'db'], [], ['http.in']])).reason).toBe('no request of the service tied to s1');
  });

  it('names the scenarios whose request two instrumentations traced twice', () => {
    expect(sequenceVerdict(model([['http.in', 'db'], ['http.in', 'http.in', 'db'], ['http.in']])).reason).toBe(
      'the request traced twice in s1: two instrumentations patched the service',
    );
  });

  it('says the instrumentation did not start when the trace says another SDK held the service, whatever the model', () => {
    const trace = '{"formatVersion":1,"notStarted":"sdk-already-started"}\n';

    expect(sequenceVerdict(model([[], [], []]), trace).reason).toBe('the instrumentation did not start: another OpenTelemetry SDK holds the service');
  });

  it('says the database client went unpatched when no sequence holds a database call', () => {
    expect(sequenceVerdict(model([['http.in'], ['http.in'], ['http.in']])).reason).toContain('mysql2 was not instrumented');
  });

  it('fails when the run wrote no model, or lost a scenario', () => {
    expect(sequenceVerdict('').reason).toBe('the run wrote no model');
    expect(sequenceVerdict(model([['http.in', 'db']])).reason).toBe('1 scenarios in the model instead of 3');
  });
});

describe('the verdict of the replay a front cell wrote', () => {
  type Frame = { moment: string; gesture?: { verb: string } };
  const navigate: Frame = { moment: 'gesture', gesture: { verb: 'navigate' } };
  const click: Frame = { moment: 'gesture', gesture: { verb: 'click' } };
  const outcome: Frame = { moment: 'outcome' };
  const model = (replays: readonly (readonly Frame[])[]): string =>
    JSON.stringify({ run: { runs: replays.map((replay, index) => ({ scenario: `s${index}`, replay })) } });

  it('passes when every scenario replays the click that lends, and the check after it', () => {
    expect(replayVerdict(model([[navigate, click, outcome], [click, click, outcome], [click, outcome]]))).toEqual({ name: 'replay', ok: true });
  });

  it('names the scenarios whose replay holds no click, or no check', () => {
    expect(replayVerdict(model([[click, outcome], [navigate, outcome], [click, outcome]])).reason).toBe('no click in the replay of s1');
    expect(replayVerdict(model([[click, outcome], [click, outcome], [navigate, click]])).reason).toBe('no check in the replay of s2');
  });

  it('fails when the run wrote no model, or lost a scenario', () => {
    expect(replayVerdict('').reason).toBe('the run wrote no model');
    expect(replayVerdict(model([[click, outcome]])).reason).toBe('1 scenarios in the model instead of 3');
  });

  it('says a scenario recorded nothing when the replay was never turned on', () => {
    expect(replayVerdict(JSON.stringify({ run: { runs: [{ scenario: 's0' }, { scenario: 's1' }, { scenario: 's2' }] } })).reason).toBe('no click in the replay of s0, s1, s2');
  });
});
