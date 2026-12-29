import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { runWordsOf } from '../../../../../src/report/pages/project/console/run-console-view';
import { runProgressTextOf } from '../../../../../src/report/pages/project/console/run-progress-view';
import { consoleAfter, consoleAtLoad, type ConsoleEvent, type RunConsole } from '../../../../../src/report/pages/project/console/run-console-state';

const translate = createTranslator(CATALOGS.en, 'en');
const context = { words: runWordsOf(translate), progressWords: runProgressTextOf(translate), logAddress: '/projects/shop/run-log/' };
const line = (text: string): ConsoleEvent => ({ kind: 'message', message: { line: text } });
const played = (events: readonly ConsoleEvent[], from: RunConsole = consoleAtLoad()): RunConsole =>
  events.reduce((state, event, at) => consoleAfter(state, event, at * 1000, context), from);
const failure = {
  reason: 'The environment did not answer.',
  diagnosis: { cause: 'Node too old.', action: 'restart the server.', command: 'nvm use' },
  facts: { node: 'v22.14.0', nodeFrom: 'server', command: 'npm run start', log: 'reports/env.log' },
  tail: ['first', 'second'],
  logName: 'env start.log',
};
const known = { phases: ['up', 'scenarios', 'down'], expected: { up: 120_000, scenarios: 50_000, down: 10_000 } };

describe('the console of a run on its project’s page', () => {
  it('shows the page as loaded until a run is entered', () => {
    expect(consoleAtLoad()).toMatchObject({ focused: false, running: false, status: null, stop: { text: null, shown: false }, entries: [], failure: null });
  });

  it('enters a run: the tiles go, the status and the stop say it runs, the console and the failure are cleared from sight', () => {
    const before = played([{ kind: 'enter' }, line('old\n'), line(`@@FAIL@@${JSON.stringify(failure)}`), { kind: 'done', done: { success: false } }]);
    const entered = consoleAfter(before, { kind: 'enter' }, 0, context);

    expect(entered).toMatchObject({
      focused: true,
      running: true,
      spinning: true,
      status: 'Running…',
      stop: { text: 'Stop the run', shown: true },
      entries: [],
      raw: [],
    });
    expect(entered).toMatchObject({ actionsShown: false, forcedShown: false, failureShown: false });
    expect(entered.failure?.said.reason).toBe('The environment did not answer.');
    expect(entered.live).toMatchObject({ status: 'Running…', stop: 'Stop the run', text: [], lines: [] });
    expect(entered.progress.shown).toBe(false);
  });

  it('writes the run’s lines, lists its scenarios with their steps, and leaves out what is meant for an IDE', () => {
    const state = played([
      { kind: 'enter' },
      line('Raising the environment…\n'),
      line(`@@SCN@@${JSON.stringify({ name: '[orders]: An order is placed', status: 'passed', steps: [{ text: 'Given a cart', status: 'passed' }] })}`),
      line('@@ENV@@ {"up":true}'),
      line(`@@SCN@@${JSON.stringify({ name: 'A refund', status: 'failed' })}`),
    ]);

    expect(state.entries.map((entry) => (entry.kind === 'text' ? entry.text : entry.line.name))).toEqual([
      'Raising the environment…\n',
      'An order is placed',
      'A refund',
    ]);
    expect(state.raw.join('')).toBe('Raising the environment…\n✓ An order is placed\n✗ A refund\n');
    expect(state.live.text).toEqual(['Raising the environment…\n']);
    expect(state.live.lines.map((scenario) => [scenario.glyph, scenario.noStep])).toEqual([
      ['✓', null],
      ['✗', '(no step)'],
    ]);
  });

  it('leaves out the lines each step of a scenario writes for the composer', () => {
    const step = (status: string) => line(`@@STEP@@${JSON.stringify({ scenario: 'A refund', index: 0, total: 1, text: 'a cart', status })}`);
    const state = played([{ kind: 'enter' }, line('Raising the environment…\n'), step('running'), step('passed')]);

    expect(state.entries).toEqual([{ kind: 'text', text: 'Raising the environment…\n' }]);
    expect(state.raw.join('')).toBe('Raising the environment…\n');
    expect(state.live.text).toEqual(['Raising the environment…\n']);
  });

  it('writes as text a marked line it cannot read', () => {
    const state = played([{ kind: 'enter' }, line('@@SCN@@{not json'), line('@@PLAN@@nope')]);

    expect(state.entries).toEqual([
      { kind: 'text', text: '@@SCN@@{not json' },
      { kind: 'text', text: '@@PLAN@@nope' },
    ]);
  });

  it('replaces the spinner by the bar once the run says its plan, and advances it with its phases and scenarios', () => {
    const state = played([
      { kind: 'enter' },
      line(`@@PLAN@@${JSON.stringify(known)}`),
      line(`@@PHASE@@${JSON.stringify({ phase: 'scenarios', total: 2 })}`),
      line(`@@SCN@@${JSON.stringify({ name: 'A', status: 'passed' })}`),
    ]);

    expect(state.spinning).toBe(false);
    expect(state.progress.said?.caption).toBe('Scenarios 1 / 2');
    expect(state.live.progress).toEqual(state.progress.said);
  });

  it('starts over when the server replays the stream from its start', () => {
    const state = played([{ kind: 'enter' }, line('one\n'), { kind: 'message', message: { reset: true } }, line('two\n')]);

    expect(state.raw).toEqual(['two\n']);
    expect(state.live.text).toEqual(['two\n']);
  });

  it('says a failure before the scenarios, its cause, its facts and the end of its log, and stops the bar in amber', () => {
    const state = played([
      { kind: 'enter' },
      line(`@@PLAN@@${JSON.stringify(known)}`),
      line(`@@PHASE@@${JSON.stringify({ phase: 'up' })}`),
      line(`@@FAIL@@${JSON.stringify(failure)}`),
    ]);

    expect(state.failureShown).toBe(true);
    expect(state.failure?.said).toMatchObject({
      reason: 'The environment did not answer.',
      logHref: '/projects/shop/run-log/env%20start.log',
      tail: { text: 'first\nsecond', shown: true },
    });
    expect(state.live.failure).toEqual(state.failure?.said);
    expect(state.progress.segments.find((segment) => segment.phase === 'up')?.ended).toBe('failed');
  });

  it('keeps the last cause and the last log said when a later failure has none', () => {
    const state = played([{ kind: 'enter' }, line(`@@FAIL@@${JSON.stringify(failure)}`), line(`@@FAIL@@${JSON.stringify({ reason: 'Again.' })}`)]);

    expect(state.failure?.said.diagnosis).toBeNull();
    expect(state.failure?.lastDiagnosis).toEqual({ cause: 'Node too old.', action: 'restart the server.', command: 'nvm use' });
    expect(state.failure?.lastLogHref).toBe('/projects/shop/run-log/env%20start.log');
  });

  it('says the run stopping, gently then forced, the stop offering to force it until forced', () => {
    const gentle = played([{ kind: 'enter' }, { kind: 'stopping', forced: false }]);
    const forced = consoleAfter(gentle, { kind: 'stopping', forced: true }, 0, context);

    expect([gentle.status, gentle.stop]).toEqual(['Stopping — tearing the environment down…', { text: 'Force the stop', shown: true }]);
    expect([forced.status, forced.stop]).toEqual(['Stopping now, without tearing down…', { text: 'Force the stop', shown: false }]);
    expect(forced.live).toMatchObject({ status: 'Stopping now, without tearing down…', stop: 'Force the stop' });
  });

  it('ends a run: its status, the spinner and the stop gone, the report offered when there is one, the actions shown', () => {
    const green = played([{ kind: 'enter' }, { kind: 'done', done: { success: true } }]);
    const red = played([{ kind: 'enter' }, { kind: 'done', done: { success: false } }]);
    const reported = played([{ kind: 'enter' }, { kind: 'done', done: { success: false, reported: true } }]);

    expect(green).toMatchObject({
      running: false,
      spinning: false,
      status: 'Execution finished',
      stop: { shown: false },
      reportShown: true,
      actionsShown: true,
      forcedShown: false,
    });
    expect([red.status, red.reportShown, reported.reportShown]).toEqual(['Execution failed', false, true]);
    expect(green.live.status).toBe('Execution finished');
  });

  it('ends a run stopped by force with its note, the bar halted in grey', () => {
    const state = played([
      { kind: 'enter' },
      line(`@@PLAN@@${JSON.stringify(known)}`),
      line(`@@PHASE@@${JSON.stringify({ phase: 'up' })}`),
      { kind: 'done', done: { stopped: 'forced' } },
    ]);

    expect(state).toMatchObject({ status: 'Run stopped', forcedShown: true });
    expect(state.progress.segments.find((segment) => segment.phase === 'up')).toMatchObject({ ended: 'halted' });
  });

  it('leaves the bar of a run stopped while its scenarios play where the run was, the phases after it empty', () => {
    const state = played([
      { kind: 'enter' },
      line(`@@PLAN@@${JSON.stringify(known)}`),
      line(`@@PHASE@@${JSON.stringify({ phase: 'up' })}`),
      line(`@@PHASE@@${JSON.stringify({ phase: 'scenarios', total: 4 })}`),
      line(`@@SCN@@${JSON.stringify({ name: 'An order is placed', status: 'passed' })}`),
      { kind: 'done', done: { stopped: 'gentle' } },
    ]);
    const segment = (phase: string) => state.progress.segments.find((candidate) => candidate.phase === phase);

    expect(segment('up')).toMatchObject({ width: '100%', ended: null });
    expect(segment('scenarios')).toMatchObject({ ended: 'halted' });
    expect(segment('scenarios')?.width).not.toBe('100%');
    expect(segment('down')?.width).toBeNull();
  });

  it('says a copy done on its button, then gives the button back the field it showed', () => {
    const copied = played([{ kind: 'copied', button: 'console' }]);
    const again = consoleAfter(copied, { kind: 'copied', button: 'console' }, 0, context);
    const back = consoleAfter(again, { kind: 'uncopied', button: 'console', path: null }, 0, context);

    expect(copied.copies.console).toEqual({ copied: true, path: 'live.copied', restore: null });
    expect(again.copies.console.restore).toBe('live.copied');
    expect(back.copies.console).toEqual({ copied: false, path: null, restore: null });
    expect(back.live.copied).toBe('Copied');
  });

  it('stops spinning and says so when the run could not even be asked for: the server did not answer', () => {
    const unreachable = played([{ kind: 'enter' }, { kind: 'notStarted', because: 'unreachable' }]);

    expect(unreachable).toMatchObject({ running: false, spinning: false, status: "The server did not answer: the run did not start.", actionsShown: true });
    expect(unreachable.stop.shown).toBe(false);
    expect(unreachable.live.status).toBe("The server did not answer: the run did not start.");
  });
});

