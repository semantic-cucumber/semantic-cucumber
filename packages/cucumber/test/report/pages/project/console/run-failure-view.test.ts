import { Window } from '../../../page-window';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { diagnoseRunFailure } from '../../../../../src/entry-points/cli/run/failure/run-diagnosis';
import { afterEach, describe, expect, it } from 'vitest';
import type { RunFailure } from '../../../../../src/entry-points/cli/run/failure/run-failure';
import { projectAddresses, renderProjectHome } from '../../../../../src/report/pages/project/project-home-page';
import { withServedScriptsInlined } from '../../../shell/served/served-scripts-inlined';

/** The run's stream as the page follows it: the test says what the run writes. */
class FakeEventSource {
  static last: FakeEventSource | undefined;
  onmessage: ((event: { data: string }) => void) | undefined;
  onerror: (() => void) | undefined;
  readyState = 1;
  private readonly listeners = new Map<string, (event: { data: string }) => void>();

  constructor() {
    FakeEventSource.last = this;
  }

  addEventListener(name: string, listener: (event: { data: string }) => void): void {
    this.listeners.set(name, listener);
  }

  close(): void {}

  write(line: string): void {
    this.onmessage?.({ data: JSON.stringify({ line }) });
  }

  end(success: boolean, stopped?: 'gentle' | 'forced'): void {
    this.listeners.get('done')?.({ data: JSON.stringify({ success, ...(stopped ? { stopped } : {}) }) });
  }

  emit(name: string, data: unknown): void {
    this.listeners.get(name)?.({ data: JSON.stringify(data) });
  }
}

const failure: RunFailure = {
  step: 'start',
  reason: '"npm run start:wiremock" stopped before the environment responded.',
  tail: ['Node.js version v22.14.0 detected.', 'The Angular CLI requires a minimum Node.js version of v22.22.3 or v24.15.0 or v26.0.0.'],
  facts: { node: 'v22.14.0', nodeFrom: 'server', command: 'npm run start:wiremock', log: 'reports/env-start.log' },
  logName: 'env-start.log',
  diagnosis: {
    cause: 'The run uses Node v22.14.0; the project asks for v22.22.3 or v24.15.0 or v26.0.0.',
    action: 'restart the server from a terminal at the right version, then open the project again from it.',
    command: 'nvm use && npx semantic-cucumber server stop',
  },
};

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

/** The home page of a project, its run started and stopped as the test writes it. */
async function failedRun(lines: readonly string[]): Promise<Document> {
  window = new Window({ url: 'http://localhost/projects/shop/home' });
  // The run starts at once; the page's presence beat is left unanswered.
  const fetch = (address: string): Promise<unknown> => (address.endsWith('/run') ? Promise.resolve({}) : new Promise(() => undefined));
  Object.assign(window, { EventSource: FakeEventSource, fetch });
  const addresses = { ...projectAddresses('shop'), runLog: '/__semantic-cucumber/run-log/shop/' };
  window.document.write(withServedScriptsInlined(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', addresses })));
  await window.happyDOM.waitUntilComplete();
  const document = window.document as unknown as Document;
  (document.getElementById('runTile') as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  for (const line of lines) FakeEventSource.last?.write(line);
  FakeEventSource.last?.end(false);
  return document;
}

const text = (document: Document, id: string): string => document.getElementById(id)?.textContent?.trim() ?? '';

describe('a run that stopped before its scenarios, on its project’s page', () => {
  it('shows the likely cause, what to do and the command, above the end of the log', async () => {
    const document = await failedRun(['Starting in the background: npm run start:wiremock\n', `@@FAIL@@${JSON.stringify(failure)}\n`]);

    expect(document.getElementById('runFailure')?.hidden).toBe(false);
    expect(text(document, 'failCauseText')).toBe(failure.diagnosis?.cause);
    expect(text(document, 'failCommandText')).toBe('nvm use && npx semantic-cucumber server stop');
    expect(text(document, 'failTailText')).toBe(failure.tail.join('\n'));
    expect(text(document, 'failTailTitle')).toBe('Last lines of reports/env-start.log');
  });

  it('shows both remedies for an ambiguous Docker pull failure, with login conditional on a private image', async () => {
    const log = "Error response from daemon: pull access denied for acme/shop, repository does not exist or may require 'docker login'";
    const diagnosis = diagnoseRunFailure({ step: 'up', text: log, nodeFrom: 'server' }, createTranslator(CATALOGS.en, 'en'));
    const dockerFailure: RunFailure = {
      step: 'up', reason: 'Environment setup failed.', tail: [log],
      facts: { nodeFrom: 'server', command: 'docker pull acme/shop', log: 'reports/env.log' },
      logName: 'env.log', diagnosis,
    };
    const document = await failedRun([`@@FAIL@@${JSON.stringify(dockerFailure)}\n`]);

    expect(text(document, 'failCauseText')).toContain('may not exist or may be private');
    expect(text(document, 'runFailure')).toContain('first check the image name and tag');
    expect(text(document, 'runFailure')).toContain('If the image is private, check your access rights');
    expect(text(document, 'failCommandText')).toBe('docker login');
    expect(text(document, 'failTailText')).toBe(log);
  });

  it('says under which Node the run ran and where it came from, the command and the log', async () => {
    const document = await failedRun([`@@FAIL@@${JSON.stringify(failure)}\n`]);

    const facts = text(document, 'failFacts');
    expect(facts).toContain("v22.14.0, the server's");
    expect(facts).toContain('npm run start:wiremock');
    expect(facts).toContain('reports/env-start.log');
  });

  it('links to the whole log, on the server', async () => {
    const document = await failedRun([`@@FAIL@@${JSON.stringify(failure)}\n`]);

    expect(document.getElementById('failLogLink')?.getAttribute('href')).toBe('/__semantic-cucumber/run-log/shop/env-start.log');
  });

  it('shows the end of the log alone when the case is unknown', async () => {
    const { diagnosis: _unknown, ...unrecognised } = failure;
    const document = await failedRun([`@@FAIL@@${JSON.stringify(unrecognised)}\n`]);

    expect(document.getElementById('failCause')?.hidden).toBe(true);
    expect(document.getElementById('failTail')?.hidden).toBe(false);
  });

  it('keeps the failure out of the console, which shows the run’s own output', async () => {
    const document = await failedRun(['Raising the environment…\n', `@@FAIL@@${JSON.stringify(failure)}\n`]);

    expect(text(document, 'runConsole')).toBe('Raising the environment…');
  });

  it('copies the console as plain text, a scenario as its status and name', async () => {
    const scenario = { name: '[orders]: An order is placed', status: 'failed', steps: [{ text: 'Given a cart', status: 'passed' }] };
    const document = await failedRun(['Raising the environment…\n', `@@SCN@@${JSON.stringify(scenario)}\n`]);

    const button = document.getElementById('consoleCopy') as HTMLButtonElement;
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(await window.navigator.clipboard.readText()).toBe('Raising the environment…\n✗ An order is placed\n');
    expect(button.textContent).toBe('Copied');
  });

  it('copies the command a diagnosis gives', async () => {
    const document = await failedRun([`@@FAIL@@${JSON.stringify(failure)}\n`]);

    (document.getElementById('failCommandCopy') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(await window.navigator.clipboard.readText()).toBe('nvm use && npx semantic-cucumber server stop');
  });
});

describe('a project left during its run, then opened again', () => {
  it('opens on the run, its output replayed, the tiles away', async () => {
    window = new Window({ url: 'http://localhost/projects/shop/home' });
    Object.assign(window, { EventSource: FakeEventSource, fetch: () => new Promise(() => undefined) });
    window.document.write(withServedScriptsInlined(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', addresses: projectAddresses('shop'), running: true })));
    await window.happyDOM.waitUntilComplete();
    const document = window.document as unknown as Document;

    FakeEventSource.last?.write('Raising the environment…\n');

    expect((document.getElementById('runview') as HTMLElement).hidden).toBe(false);
    expect((document.getElementById('tiles') as HTMLElement).hidden).toBe(true);
    expect(document.getElementById('runConsole')?.textContent).toBe('Raising the environment…\n');
  });
});

describe('stopping a run from the page', () => {
  async function running(environmentDown?: string) {
    window = new Window({ url: 'http://localhost/projects/shop/home' });
    const posted: string[] = [];
    const fetch = (address: string): Promise<unknown> => (posted.push(address), address.endsWith('/run') ? Promise.resolve({}) : new Promise(() => undefined));
    Object.assign(window, { EventSource: FakeEventSource, fetch });
    window.document.write(withServedScriptsInlined(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', addresses: projectAddresses('shop'), ...(environmentDown ? { environmentDown } : {}) })));
    await window.happyDOM.waitUntilComplete();
    const document = window.document as unknown as Document;
    (document.getElementById('runTile') as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { document, posted };
  }
  const stopButton = (document: Document) => document.getElementById('runStop') as HTMLElement;
  const status = (document: Document) => document.getElementById('runStatus')?.textContent;

  it('offers to stop while the run goes on, and asks the server when clicked', async () => {
    const { document, posted } = await running();

    expect(stopButton(document).hidden).toBe(false);
    stopButton(document).click();

    expect(posted.at(-1)).toBe('/projects/shop/stop');
  });

  it('says it tears the environment down, then offers to force', async () => {
    const { document } = await running();

    FakeEventSource.last?.emit('stopping', { forced: false });

    expect(status(document)).toBe('Stopping — tearing the environment down…');
    expect(stopButton(document).textContent).toBe('Force the stop');
  });

  it('ends on a stopped run, not a failed one', async () => {
    const { document } = await running();

    FakeEventSource.last?.end(false, 'gentle');

    expect(status(document)).toBe('Run stopped');
    expect(stopButton(document).hidden).toBe(true);
    expect((document.getElementById('runForced') as HTMLElement).hidden).toBe(true);
  });

  it('after a forced stop, warns the environment may be up and gives its teardown to copy', async () => {
    const { document } = await running('npm run wiremock:down');

    FakeEventSource.last?.end(false, 'forced');

    expect((document.getElementById('runForced') as HTMLElement).hidden).toBe(false);
    expect(document.getElementById('downCommand')?.textContent).toBe('npm run wiremock:down');
  });
});
