import { afterEach, describe, expect, it } from 'vitest';
import { CliTerminal } from './cli-terminal';
import { cucumberSuite } from './project-templates';
import { ScratchProject } from './scratch-project';

const SCENARIO_TIMEOUT_MS = 180_000;
const APPLICATION_QUESTION = 'Address of the application under test';
const OPTIONAL_QUESTIONS = ['Database', 'Message bus', 'Mock server', 'Cache'];
const EXPLORER_KEYS = 'Enter to go on';

describe('init on a suite that already runs, in a terminal, asks each connection by a menu', () => {
  let project: ScratchProject | undefined;
  let terminal: CliTerminal | undefined;

  afterEach(async () => {
    await terminal?.close();
    project?.remove();
  });

  async function declineTheOptionalConnections(open: CliTerminal): Promise<void> {
    for (const question of OPTIONAL_QUESTIONS) await open.choose(question, 'None');
    await open.waitFor(EXPLORER_KEYS);
    await open.pressKey('Enter');
    await open.answer('Write these files?', 'y');
  }

  it("keeps the variable the suite reads, saying its default, when the first choice is taken", async () => {
    project = ScratchProject.create('existing-keep', cucumberSuite());
    terminal = await CliTerminal.start(project, 'init');
    await terminal.answer('Project name', '');

    const proposal = await terminal.lineOf('as your suite does');
    expect(proposal).toContain('APP_BASE_URL');
    expect(proposal).toContain('http://localhost:3000');
    await terminal.accept(APPLICATION_QUESTION);
    await declineTheOptionalConnections(terminal);

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('semantics/init.ts')).toMatch(/APP_BASE_URL \?\? 'http:\/\/localhost:3000'/);
  }, SCENARIO_TIMEOUT_MS);

  it('asks another address only once it is chosen, and makes it the default of the same variable', async () => {
    project = ScratchProject.create('existing-other', cucumberSuite());
    terminal = await CliTerminal.start(project, 'init');
    await terminal.answer('Project name', '');

    await terminal.choose(APPLICATION_QUESTION, 'Another address');
    await terminal.answer('APP_BASE_URL =', 'http://localhost:3100');
    await declineTheOptionalConnections(terminal);

    expect(await terminal.exitCode()).toBe(0);
    const init = project.read('semantics/init.ts');
    expect(init).toMatch(/APP_BASE_URL \?\? 'http:\/\/localhost:3100'/);
    expect(init).not.toContain('withDatabase');
  }, SCENARIO_TIMEOUT_MS);

  it('comes back to the menu when another address is left empty', async () => {
    project = ScratchProject.create('existing-back', cucumberSuite());
    terminal = await CliTerminal.start(project, 'init');
    await terminal.answer('Project name', '');

    await terminal.choose(APPLICATION_QUESTION, 'Another address');
    await terminal.answer('APP_BASE_URL =', '');
    await terminal.choose(APPLICATION_QUESTION, 'as your suite does');
    await declineTheOptionalConnections(terminal);

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('semantics/init.ts')).toMatch(/APP_BASE_URL \?\? 'http:\/\/localhost:3000'/);
  }, SCENARIO_TIMEOUT_MS);

  it('shows the files to be written one at a time, the list on the left and the content on the right', async () => {
    project = ScratchProject.create('existing-explorer', cucumberSuite());
    terminal = await CliTerminal.start(project, 'init');
    await terminal.answer('Project name', '');

    await terminal.accept(APPLICATION_QUESTION);
    for (const question of OPTIONAL_QUESTIONS) await terminal.choose(question, 'None');
    await terminal.waitFor(EXPLORER_KEYS);

    expect(await terminal.lineOf('semantics/init.ts')).toMatch(/❯ semantics\/init\.ts\s+│/);
    expect(await terminal.screen()).toContain('initSemantics');
    expect(await terminal.screen()).not.toContain('"scripts"');

    for (let line = await terminal.lineOf('❯'); !line.includes('package.json'); line = await terminal.lineOf('❯')) await terminal.pressKey('Down');

    expect(await terminal.screen()).not.toContain('initSemantics');
    await terminal.pressKey('Enter');
    await terminal.answer('Write these files?', 'y');
    expect(await terminal.exitCode()).toBe(0);
  }, SCENARIO_TIMEOUT_MS);
});
