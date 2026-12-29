import { afterEach, describe, expect, it } from 'vitest';
import { CliTerminal } from './cli-terminal';
import { typecheck } from './project-checks';
import { emptyProject, REGULAR_EXPRESSION_STEPS, suiteWithRegularExpressions } from './project-templates';
import { ScratchProject } from './scratch-project';
import { semanticCucumber } from './semantic-cucumber';

const SCENARIO_TIMEOUT_MS = 180_000;

describe('in a terminal', () => {
  let project: ScratchProject | undefined;
  let terminal: CliTerminal | undefined;

  afterEach(async () => {
    await terminal?.close();
    project?.remove();
  });

  it('generate asks what the command line leaves out of a use case, and names no actor to play it', async () => {
    project = ScratchProject.create('terminal-generate', emptyProject());
    terminal = await CliTerminal.start(project, 'generate', 'use-case', '--infra', 'back');

    await terminal.answer('What does the use case do', 'Place an order');
    await terminal.answer('Its name', '');
    await terminal.choose('What triggers it', 'an HTTP call');
    await terminal.answer('The route', 'POST /orders');
    await terminal.choose('Who may call it', 'authenticated');
    await terminal.answer('The address the application under test answers on', '');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('semantics/init.ts')).toContain("'http://localhost:3000'");
    expect(project.has('semantics/actors')).toBe(false);
  }, SCENARIO_TIMEOUT_MS);

  it('generate actor asks the nature of the actor with a menu', async () => {
    project = ScratchProject.create('terminal-generate-actor', emptyProject());
    terminal = await CliTerminal.start(project, 'generate', 'actor', 'customer', '--infra', 'back', '--base-url', 'http://localhost:3000');

    await terminal.choose('What kind of actor?', 'Service');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('semantics/actors/customer.actor.ts')).toContain('export class Customer extends Actors.Service');
  }, SCENARIO_TIMEOUT_MS);

  it('says nothing more is written and exits with 130 when a menu is left by Ctrl-C', async () => {
    project = ScratchProject.create('terminal-interrupted', emptyProject());
    terminal = await CliTerminal.start(project, 'generate', 'actor', 'customer', '--infra', 'back', '--base-url', 'http://localhost:3000');

    await terminal.interrupt('What kind of actor?');

    expect(await terminal.exitCode()).toBe(130);
    expect(await terminal.screen()).toContain('Interrupted: nothing more is written');
    expect(project.has('semantics/actors')).toBe(false);
  }, SCENARIO_TIMEOUT_MS);

  it('init starts a new suite from its answers, and writes nothing before they are confirmed', async () => {
    project = ScratchProject.create('terminal-init', emptyProject());
    terminal = await CliTerminal.start(project, 'init');

    await terminal.answer('Folder where the suite goes', 'test/integration');
    await terminal.answer('Project name', '');
    await terminal.choose('What does the suite test?', 'back');
    await terminal.answer('The address the application under test answers on', 'http://localhost:3100');
    await terminal.answer('An actor of the scenarios', 'customer');
    await terminal.choose('What kind of actor?', 'Human');
    await terminal.answer('An actor of the scenarios', '');
    await terminal.tickExactly('Which systems does the service use?', ['MySQL']);
    await terminal.answer('The domains, separated by commas', 'ordering');
    await terminal.answer('MySQL view', 'orders');
    await terminal.waitFor('Write these files?');

    expect(project.has('test/integration/semantics')).toBe(false);

    await terminal.answer('Write these files?', 'y');

    expect(await terminal.exitCode()).toBe(0);
    const suite = 'test/integration/semantics';
    const init = project.read(`${suite}/init.ts`);
    expect(init).toContain("'http://localhost:3100'");
    expect(init).toContain('withDatabase(');
    expect(init).toContain('customer: Customer');
    expect(project.read(`${suite}/actors/customer.actor.ts`)).toContain('extends Actors.Human');
    expect(project.read(`${suite}/domains/ordering/views/orders.db.ts`)).toContain('Systems.SqlDatabase');
    expect(project.has(`${suite}/semantic-types.generated.ts`)).toBe(true);
  }, SCENARIO_TIMEOUT_MS);

  it('init writes nothing when the recap is declined', async () => {
    project = ScratchProject.create('terminal-init-declined', emptyProject());
    const before = project.contents();
    terminal = await CliTerminal.start(project, 'init');

    await terminal.answer('Folder where the suite goes', 'test/integration');
    await terminal.answer('Project name', '');
    await terminal.choose('What does the suite test?', 'back');
    await terminal.answer('The address the application under test answers on', '');
    await terminal.answer('An actor of the scenarios', '');
    await terminal.tickExactly('Which systems does the service use?', []);
    await terminal.answer('The domains, separated by commas', '');
    await terminal.answer('Write these files?', 'n');

    await terminal.exitCode();
    expect(project.contents()).toEqual(before);
  }, SCENARIO_TIMEOUT_MS);

  it('migrate-expressions writes the rewrites once they are confirmed', async () => {
    project = ScratchProject.create('terminal-migrate', suiteWithRegularExpressions());
    terminal = await CliTerminal.start(project, 'migrate-expressions');

    await terminal.answer('Write these', 'y');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('steps/cart.steps.ts')).toContain('I have {int} item(s) in my cart');
  }, SCENARIO_TIMEOUT_MS);

  it('migrate-expressions writes nothing when the rewrites are declined', async () => {
    project = ScratchProject.create('terminal-migrate-declined', suiteWithRegularExpressions());
    terminal = await CliTerminal.start(project, 'migrate-expressions');

    await terminal.answer('Write these', 'n');

    await terminal.exitCode();
    expect(project.read('steps/cart.steps.ts')).toBe(REGULAR_EXPRESSION_STEPS);
  }, SCENARIO_TIMEOUT_MS);

  it('produces, from init, a suite that compiles', async () => {
    project = ScratchProject.create('terminal-init-compiles', { ...emptyProject(), 'tsconfig.json': '{"compilerOptions":{"target":"ES2022","module":"ESNext","moduleResolution":"Bundler","strict":true,"noEmit":true,"skipLibCheck":true,"types":["node"]},"include":["test/integration/semantics"]}\n' });
    terminal = await CliTerminal.start(project, 'init');

    await terminal.answer('Folder where the suite goes', 'test/integration');
    await terminal.answer('Project name', '');
    await terminal.choose('What does the suite test?', 'back');
    await terminal.answer('The address the application under test answers on', '');
    await terminal.answer('An actor of the scenarios', 'order manager');
    await terminal.choose('What kind of actor?', 'Service');
    await terminal.answer('An actor of the scenarios', '');
    await terminal.tickExactly('Which systems does the service use?', ['MySQL', 'MongoDB', 'Kafka', 'external HTTP APIs']);
    await terminal.answer('The domains, separated by commas', 'ordering, stock');
    await terminal.answerEach('', 'orders', 'Write these files?');
    await terminal.answer('Write these files?', 'y');
    await terminal.exitCode();
    const init = project.read('test/integration/semantics/init.ts');
    expect(init).toContain('withBus(');
    expect(init).toContain('withExternalApis(');
    expect(init).toContain("withDatabase('documents'");

    const checked = await typecheck(project);

    expect(checked.stdout + checked.stderr).toBe('');
    expect(checked.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);

  it('generate asks the family of a system, then its domain, a new one included', async () => {
    project = ScratchProject.create('terminal-generate-system', emptyProject());
    terminal = await CliTerminal.start(project, 'generate', 'system', 'notifier', '--infra', 'back', '--base-url', 'http://localhost:3000');

    await terminal.choose('What kind of system?', 'Mailbox');
    await terminal.accept('Does it need behaviour of its own');
    await terminal.choose('Which domain does it belong to?', 'a new domain');
    await terminal.answer("The new domain's name", 'messaging');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('semantics/domains/messaging/views/notifier.ts')).toContain('Systems.Mailbox');
  }, SCENARIO_TIMEOUT_MS);

  it('generate asks which database view holds a table, among those the suite has', async () => {
    project = ScratchProject.create('terminal-generate-table', emptyProject());
    await semanticCucumber(project, 'generate', 'table', 'orders', '--db', 'orders', '--domain', 'ordering', '--infra', 'back');
    terminal = await CliTerminal.start(project, 'generate', 'table', 'order_lines');

    await terminal.choose('Which database view holds the table?', 'orders (ordering)');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('semantics/domains/ordering/views/orders.db.ts')).toContain("'order_lines'");
  }, SCENARIO_TIMEOUT_MS);
});
