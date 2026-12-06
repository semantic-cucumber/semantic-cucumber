import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import type { SequenceDiagnosis } from '../../../../../../../../../src/model/sequence/sequence-diagnosis';
import { renderFromModel } from '../../../../../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../../../../../src/vocabulary/scenario-identity';
import { asServedAt } from '../../../../../../../../entry-points/server/served-page-fixture';

const scenario = {
  feature: 'features/read.feature',
  scenario: 'A customer reads an order',
  line: 3,
  key: scenarioKey('features/read.feature', 3, 'A customer reads an order'),
  actors: ['customer'],
  actions: ['Read an order'],
  outcomes: ['200'],
  entities: [],
  facts: [],
  roles: [],
  rolesExplicit: false,
  scope: [],
  scopeExplicit: false,
  scopeKind: null,
  authentications: [],
  writes: [],
  dependencies: [],
  steps: 2,
  semanticSteps: 1,
};
const result = {
  models: [scenario],
  actions: [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }] }],
  featureFiles: 1,
  stepFiles: 1,
} as unknown as CheckResult;

const diagnosis = (stage: SequenceDiagnosis['stage'], packageFound = true): SequenceDiagnosis => ({
  stage,
  packageFound,
  configFile: '/work/back/semantic-cucumber.json',
  declarationLine: '"sequenceTrace": "reports/sequence.ndjson"',
  installCommand: 'npx yalc add --dev @semantic-cucumber/otel && npm install',
  startCommand: 'node --import @semantic-cucumber/otel/register dist/server.js',
  startedByCompose: true,
});

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

/** The Sequence view of the scenario, opened on an address. */
async function sequenceView(options: { sequenceDiagnosis?: SequenceDiagnosis; sequenceDeclarationAddress?: string }, url = 'http://localhost/report.html') {
  const window = new Window({ url: `${url}#tab=explorer&explore=scenario&scenario=${encodeURIComponent(scenario.key)}&view=sequence` });
  windows.push(window);
  const requests: { address: string; method: string | undefined }[] = [];
  let answer: () => Promise<unknown> = () => new Promise(() => undefined);
  (window as unknown as { fetch: unknown }).fetch = (address: string, init?: { method?: string }) => {
    requests.push({ address, method: init?.method });
    return answer();
  };
  window.document.write(asServedAt(window.location.href, renderFromModel(buildReportModel(result), options)));
  await window.happyDOM.waitUntilComplete();
  const text = (window.document.getElementById('usecaseBox')?.textContent ?? '').replace(/\s+/g, ' ');
  const steps = Object.fromEntries([...window.document.querySelectorAll('.seq-step')].map((step) => [step.getAttribute('data-step'), step.className.replace('seq-step ', '')]));
  return { window, requests, answerWith: (next: () => Promise<unknown>) => (answer = next), text, steps, commands: [...window.document.querySelectorAll('.seq-cmd code')].map((code) => code.textContent) };
}

describe('the Sequence view of a scenario with no diagram', () => {
  it('keeps the generic message when the render looked at nothing', async () => {
    const { text } = await sequenceView({});

    expect(text).toContain('No sequence for this scenario.');
    expect(text).toContain('The "Sequence diagrams" page of the documentation');
  });

  it('shows the whole way from the start, the declaration first, every command to copy', async () => {
    const { text, steps, commands } = await sequenceView({ sequenceDiagnosis: diagnosis('declare', false) });

    expect(text).toContain('Enable sequence diagrams');
    expect(text).toContain('0 of 4 steps done');
    expect(steps).toEqual({ declare: 'current', install: 'todo', start: 'todo', forward: 'todo' });
    expect(text).toContain('/work/back/semantic-cucumber.json');
    expect(text).toContain('versioned');
    expect(commands).toEqual([
      '"sequenceTrace": "reports/sequence.ndjson"',
      'npx yalc add --dev @semantic-cucumber/otel && npm install',
      'node --import @semantic-cucumber/otel/register dist/server.js',
      'SEMANTIC_CUCUMBER_TRACE_FILE: ${SEMANTIC_CUCUMBER_TRACE_FILE:-}',
    ]);
  });

  it('ticks what the library can check, and leads to the start command next', async () => {
    const { text, steps, commands } = await sequenceView({ sequenceDiagnosis: diagnosis('run') });

    expect(steps).toEqual({ declare: 'done', install: 'done', start: 'current', forward: 'todo' });
    expect(text).toContain('2 of 4 steps done');
    expect(text).toContain('Then launch a run');
    expect(commands).toEqual(['node --import @semantic-cucumber/otel/register dist/server.js', 'SEMANTIC_CUCUMBER_TRACE_FILE: ${SEMANTIC_CUCUMBER_TRACE_FILE:-}']);
  });

  it('says the start command and the variable go in docker-compose.yml when Docker Compose raises the environment', async () => {
    const { text } = await sequenceView({ sequenceDiagnosis: diagnosis('run') });

    expect(text).toContain('In docker-compose.yml, in the command: of the service under test, replace what starts it');
    expect(text).toContain('In docker-compose.yml, add to the environment: of the same service');
  });

  it('says where else when the environment is raised another way, the variable passed by env.up as is', async () => {
    const { text, commands } = await sequenceView({ sequenceDiagnosis: { ...diagnosis('run'), startedByCompose: false } });

    expect(text).toContain('Wherever the service is started for the tests');
    expect(text).toContain('a service started by env.up receives it as is');
    expect(text).not.toContain('docker-compose.yml');
    expect(commands).toContain('SEMANTIC_CUCUMBER_TRACE_FILE');
  });

  it('leaves the start and the trace file both to check when the last run wrote no trace, the one missing untold', async () => {
    const { text, steps } = await sequenceView({ sequenceDiagnosis: diagnosis('instrument') });

    expect(steps).toEqual({ declare: 'done', install: 'done', start: 'check', forward: 'check' });
    expect(text).toContain('To check');
    expect(text).toContain('Check that the service loads the instrumentation (step 3) and receives the trace file variable (step 4)');
  });

  it('says nothing is to be fixed when the service traced nothing for this scenario, with no steps', async () => {
    const { text, steps, commands } = await sequenceView({ sequenceDiagnosis: diagnosis('untraced', false) });

    expect(text).toContain('Nothing to fix');
    expect(steps).toEqual({});
    expect(commands).toEqual([]);
  });

  it('copies the command to the clipboard from its button', async () => {
    const { window } = await sequenceView({ sequenceDiagnosis: diagnosis('declare') });
    const copied: string[] = [];
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: (text: string) => (copied.push(text), Promise.resolve()) }, configurable: true });

    (window.document.querySelector('.seq-copy') as unknown as { click(): void }).click();

    expect(copied).toEqual(['"sequenceTrace": "reports/sequence.ndjson"']);
  });

  describe('the "Add it" button', () => {
    const address = '/__semantic-cucumber/sequence-trace/back';
    const button = (window: Window) => window.document.getElementById('seqDeclare') as unknown as { click(): void } | null;

    it('is offered when served, at the declaration step', async () => {
      const { window } = await sequenceView({ sequenceDiagnosis: diagnosis('declare'), sequenceDeclarationAddress: address });

      expect(button(window)).not.toBeNull();
    });

    it('is not offered in a written file, which has no server to write the configuration', async () => {
      const { window, commands } = await sequenceView({ sequenceDiagnosis: diagnosis('declare'), sequenceDeclarationAddress: address }, 'file:///work/back/reports/semantic-report.html');

      expect(button(window)).toBeNull();
      expect(commands[0]).toBe('"sequenceTrace": "reports/sequence.ndjson"');
    });

    it('is not offered without an address to write to', async () => {
      const { window } = await sequenceView({ sequenceDiagnosis: diagnosis('declare') });

      expect(button(window)).toBeNull();
    });

    it('is not offered past the declaration step', async () => {
      const { window } = await sequenceView({ sequenceDiagnosis: diagnosis('run'), sequenceDeclarationAddress: address });

      expect(button(window)).toBeNull();
    });

    it('asks the server to declare the trace with a POST', async () => {
      const { window, requests, answerWith } = await sequenceView({ sequenceDiagnosis: diagnosis('declare'), sequenceDeclarationAddress: address });
      answerWith(() => new Promise(() => undefined));

      button(window)?.click();

      expect(requests).toEqual([{ address, method: 'POST' }]);
    });

    it('says why the server refused, the page staying as it is', async () => {
      const { window, answerWith } = await sequenceView({ sequenceDiagnosis: diagnosis('declare'), sequenceDeclarationAddress: address });
      answerWith(() => Promise.resolve({ ok: false, status: 400, text: () => Promise.resolve('/work/back/semantic-cucumber.json is not valid JSON') }));

      button(window)?.click();
      await new Promise((resolve) => window.setTimeout(resolve, 0));

      expect(window.document.getElementById('seqDeclareState')?.textContent).toBe('Could not add it: /work/back/semantic-cucumber.json is not valid JSON');
    });
  });
});
