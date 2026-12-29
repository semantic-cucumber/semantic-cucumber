import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { everythingPrinted, type ProcessOutcome } from './processes';
import { cucumberDryRun, typecheck } from './project-checks';
import { emptyProject } from './project-templates';
import { ScratchProject } from './scratch-project';
import { semanticCucumber } from './semantic-cucumber';

const SCENARIO_TIMEOUT_MS = 180_000;

const PLACE_ORDER = ['use-case', '--description', 'Place an order', '--route', 'POST /orders', '--access', 'authenticated'];

/** `customer:Human`: the actor of that name and nature. */
function actorOf(nameAndKind: string): string[] {
  const [name = '', kind = ''] = nameAndKind.split(':');
  return ['actor', name, '--kind', kind];
}

describe('generate, outside a terminal, in a project that has no init.ts yet', () => {
  let project: ScratchProject;

  beforeAll(() => {
    project = ScratchProject.create('generate-missing', emptyProject());
  });
  afterAll(() => project.remove());

  it('refuses without --infra, prints the usage, and writes nothing', async () => {
    const before = project.contents();

    const outcome = await semanticCucumber(project, 'generate', 'system', 'catalog');

    expect(outcome.exitCode).toBe(2);
    expect(everythingPrinted(outcome)).toContain('--infra');
    expect(project.contents()).toEqual(before);
  });

  it('refuses a use case without --route, and writes nothing', async () => {
    const before = project.contents();

    const outcome = await semanticCucumber(project, 'generate', 'use-case', '--description', 'Place an order', '--infra', 'back');

    expect(outcome.exitCode).toBe(2);
    expect(everythingPrinted(outcome)).toContain('--route');
    expect(project.contents()).toEqual(before);
  });

  it('writes nothing with --dry-run', async () => {
    const before = project.contents();

    const outcome = await semanticCucumber(project, 'generate', ...actorOf('customer:Human'), '--infra', 'back', '--dry-run');

    expect(outcome.exitCode).toBe(0);
    expect(outcome.stdout).toContain('customer.actor.ts');
    expect(project.contents()).toEqual(before);
  });
});

describe('generate builds a back-end suite one declaration at a time', () => {
  let project: ScratchProject;
  const outcomes: ProcessOutcome[] = [];

  beforeAll(async () => {
    project = ScratchProject.create('generate-back', emptyProject());
    outcomes.push(await semanticCucumber(project, 'generate', ...actorOf('customer:Human'), '--infra', 'back'));
    outcomes.push(await semanticCucumber(project, 'generate', ...PLACE_ORDER));
    outcomes.push(await semanticCucumber(project, 'generate', ...actorOf('order manager:Service')));
    outcomes.push(await semanticCucumber(project, 'generate', 'use-case', '--description', 'Restock the shelves', '--route', 'POST /restocks', '--access', 'authenticated'));
    outcomes.push(await semanticCucumber(project, 'generate', 'table', 'orders', '--db', 'orders', '--domain', 'ordering'));
    outcomes.push(await semanticCucumber(project, 'generate', 'table', 'order_lines', '--db', 'orders'));
    outcomes.push(await semanticCucumber(project, 'generate', 'system', 'catalog'));
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('succeeds at every command', () => {
    expect(outcomes.map((outcome) => outcome.exitCode)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('starts init.ts on a back-end infrastructure answering on the default address', () => {
    const init = project.read('semantics/init.ts');

    expect(init).toContain('back(');
    expect(init).toContain("process.env['APP_BASE_URL'] ?? 'http://localhost:3000'");
  });

  it('writes the use cases, which name no actor', () => {
    const useCases = project.read('semantics/use-cases.ts');

    expect(useCases.match(/exec: \(http\) => http\.call\(\),/g)).toHaveLength(2);
  });

  it('writes an actor of the nature asked for', () => {
    expect(project.read('semantics/actors/customer.actor.ts')).toBe(
      "import { Actors } from '@semantic-cucumber/cucumber';\n\nexport class Customer extends Actors.Human {}\n",
    );
  });

  it('names an actor of several words in kebab-case, and lists it under the name sentences use', () => {
    expect(project.read('semantics/actors/order-manager.actor.ts')).toContain('export class OrderManager extends Actors.Service');
    const init = project.read('semantics/init.ts');
    expect(init).toContain('customer: Customer');
    expect(init).toContain("'order manager': OrderManager");
  });

  it('adds a second table to the view that already exists, in its domain', () => {
    const view = project.read('semantics/domains/ordering/views/orders.db.ts');

    expect(view).toContain("'orders'");
    expect(view).toContain("'order_lines'");
    expect(project.has('semantics/systems/orders.db.ts')).toBe(false);
  });

  it('writes an external API among the shared systems when no domain is given', () => {
    expect(project.read('semantics/systems/catalog.ts')).toContain('ExternalApi');
  });

  // An actor init.ts does not declare yet, whose file is there: the refusal of a declared actor cannot answer for it.
  it('never overwrites a file that exists', async () => {
    project.write('semantics/actors/courier.actor.ts', '// kept by hand\n');

    const outcome = await semanticCucumber(project, 'generate', ...actorOf('courier:Service'));

    expect(project.read('semantics/actors/courier.actor.ts')).toBe('// kept by hand\n');
    expect(`${outcome.stdout}${outcome.stderr}`).toContain('courier.actor.ts already exists: nothing was written.');
    project.write('semantics/actors/courier.actor.ts', "import { Actors } from '@semantic-cucumber/cucumber';\n\nexport class Courier extends Actors.Service {}\n");
  });

  it('produces a suite that compiles', async () => {
    const outcome = await typecheck(project);

    expect(outcome.stdout + outcome.stderr).toBe('');
    expect(outcome.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);

  it('produces a suite Cucumber loads', async () => {
    const outcome = await cucumberDryRun(project, ['semantics/**/*.ts']);

    expect(outcome.stderr).toBe('');
    expect(outcome.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);
});

describe('generate writes under the domain as features/ names it', () => {
  let project: ScratchProject;
  const outcomes: ProcessOutcome[] = [];

  beforeAll(async () => {
    project = ScratchProject.create('generate-domain-folder', emptyProject());
    outcomes.push(await semanticCucumber(project, 'generate', ...actorOf('customer:Human'), '--infra', 'back'));
    outcomes.push(await semanticCucumber(project, 'generate', 'system', 'loyalty', '--domain', 'giftCards'));
    outcomes.push(await semanticCucumber(project, 'generate', 'table', 'gift_cards', '--db', 'gifts', '--domain', 'giftCards'));
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('keeps the name of a domain of several words for its system and its table, as check compares it to features/', () => {
    expect(outcomes.map((outcome) => outcome.exitCode)).toEqual([0, 0, 0]);
    expect(project.has('semantics/domains/giftCards/views/loyalty.ts')).toBe(true);
    expect(project.has('semantics/domains/giftCards/views/gifts.db.ts')).toBe(true);
  });
});

describe('generate builds a front-end suite', () => {
  let project: ScratchProject;
  let outcome: ProcessOutcome;

  beforeAll(async () => {
    project = ScratchProject.create('generate-front', emptyProject());
    outcome = await semanticCucumber(project, 'generate', 'page', 'cart', '--route', '/cart', '--scope', 'main', '--access', 'authenticated', '--infra', 'front');
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('starts init.ts on a front-end infrastructure and lists the page in it', () => {
    expect(outcome.exitCode).toBe(0);
    const init = project.read('semantics/init.ts');
    expect(init).toContain("from '@semantic-cucumber/system'");
    expect(init).toContain("process.env['APP_BASE_URL'] ?? 'http://localhost:4200'");
    expect(init).toMatch(/pages: \[[^\]]*cart/i);
  });

  it('writes the page on its route, shown in the element its scope names', () => {
    const page = project.read('semantics/pages/cart.page.ts');

    expect(page).toContain("'/cart'");
    expect(page).toContain("scope: UI.by.css('main')");
  });

  it('refuses a page without --route', async () => {
    const refused = await semanticCucumber(project, 'generate', 'page', 'checkout');

    expect(refused.exitCode).toBe(2);
    expect(project.has('semantics/pages/checkout.page.ts')).toBe(false);
  });

  it('produces a suite that compiles', async () => {
    const checked = await typecheck(project);

    expect(checked.stdout + checked.stderr).toBe('');
    expect(checked.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);
});

describe('generate refuses what it cannot write, and says why', () => {
  let project: ScratchProject;

  beforeAll(async () => {
    project = ScratchProject.create('generate-refusals', emptyProject());
    await semanticCucumber(project, 'generate', ...actorOf('customer:Human'), '--infra', 'back');
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('prints the usage when no kind is given, as asked, with exit code 0', async () => {
    const outcome = await semanticCucumber(project, 'generate');

    expect(outcome.stdout).toContain('generate use-case --description');
    expect(outcome.exitCode).toBe(0);
  });

  it('refuses a kind it does not know, naming the ones it does', async () => {
    const outcome = await semanticCucumber(project, 'generate', 'widget', 'cart');

    expect(outcome.exitCode).toBe(2);
    expect(everythingPrinted(outcome)).toContain('use-case, actor, system, table, page');
  });

  it('refuses an actor nature it does not know, naming the ones it does', async () => {
    const outcome = await semanticCucumber(project, 'generate', ...actorOf('robot:Robot'));

    expect(outcome.exitCode).toBe(2);
    expect(everythingPrinted(outcome)).toContain('Human, Anonymous, Service, Consumer, Cron, Webhook, System');
    expect(project.has('semantics/actors/robot.actor.ts')).toBe(false);
  });

  it('refuses an actor already declared, with exit code 2', async () => {
    const outcome = await semanticCucumber(project, 'generate', ...actorOf('customer:Service'));

    expect(outcome.exitCode).toBe(2);
    expect(everythingPrinted(outcome)).toContain('customer is already declared in semantics/init.ts');
  });

  it.each([
    ['a value missing outside a terminal', ['generate', 'page', 'courier']],
    ['a value not among those allowed', ['generate', ...actorOf('courier:Robot')]],
    ['a kind it does not know', ['generate', 'widget', 'cart']],
    ['an actor already declared', ['generate', ...actorOf('customer:Human')]],
  ])('opens its refusal of %s on ✖, as every refusal of the command line does', async (_case, args) => {
    const outcome = await semanticCucumber(project, ...args);

    expect(outcome.stderr.trimStart().startsWith('✖')).toBe(true);
  });
});

describe('generate writes each family and store as the documentation shows', () => {
  let project: ScratchProject;

  beforeAll(async () => {
    project = ScratchProject.create('generate-families', emptyProject());
    await semanticCucumber(project, 'generate', 'system', 'catalog', '--infra', 'back', '--base-url', 'http://localhost:3100');
    await semanticCucumber(project, 'generate', 'system', 'payments', '--with-behaviour', '--domain', 'billing');
    await semanticCucumber(project, 'generate', 'system', 'mailer', '--family', 'Mailbox');
    await semanticCucumber(project, 'generate', 'table', 'reviews', '--db', 'reviews', '--store', 'mongo');
    await semanticCucumber(project, 'generate', 'table', 'ratings', '--db', 'reviews');
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('starts init.ts on the address given', () => {
    expect(project.read('semantics/init.ts')).toContain("'http://localhost:3100'");
  });

  it('declares a system without behaviour in one create call', () => {
    expect(project.read('semantics/systems/catalog.ts')).toContain('export const catalog = Systems.ExternalApi.create({');
  });

  it('declares a class only when the system needs behaviour of its own, a mailbox too', () => {
    expect(project.read('semantics/domains/billing/views/payments.ts')).toContain('class Payments extends Systems.ExternalApi.with({');
    expect(project.read('semantics/systems/mailer.ts')).toContain('export const mailer = Systems.Mailbox.create({');
  });

  it('declares a document database with collections, and adds the next table to it', () => {
    const view = project.read('semantics/systems/reviews.db.ts');

    expect(view).toContain('Systems.DocumentDatabase');
    expect(view).toContain("collection<ReviewsRow>('reviews')");
    expect(view).toContain("collection<RatingsRow>('ratings')");
  });
});

describe('generate in an init.ts it cannot edit', () => {
  const HAND_WRITTEN_INIT = "import { initSemantics } from '@semantic-cucumber/cucumber';\n\nconst options = {};\ninitSemantics(options);\n";
  let project: ScratchProject;
  let outcome: ProcessOutcome;

  beforeAll(async () => {
    project = ScratchProject.create('generate-manual', { ...emptyProject(), 'semantics/init.ts': HAND_WRITTEN_INIT });
    outcome = await semanticCucumber(project, 'generate', ...actorOf('admin:Human'), '--infra', 'back');
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('writes the declaration, leaves init.ts as it is, and prints the lines to add by hand', () => {
    expect(outcome.exitCode).toBe(0);
    expect(project.has('semantics/actors/admin.actor.ts')).toBe(true);
    expect(project.read('semantics/init.ts')).toBe(HAND_WRITTEN_INIT);
    expect(outcome.stdout).toContain("import { Admin } from './actors/admin.actor';");
  });
});

describe('generate in a suite below the project root', () => {
  let project: ScratchProject;
  let started: ProcessOutcome;
  let fromTheRoot: ProcessOutcome;

  beforeAll(async () => {
    project = ScratchProject.create('generate-nested', emptyProject());
    started = await semanticCucumber(project, 'generate', ...actorOf('customer:Human'), '--infra', 'back', '--root', 'test/integration');
    fromTheRoot = await semanticCucumber(project, 'generate', ...actorOf('admin:Human'));
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('starts the suite under --root, then finds it from the project root', () => {
    expect([started.exitCode, fromTheRoot.exitCode]).toEqual([0, 0]);
    expect(project.has('test/integration/semantics/actors/customer.actor.ts')).toBe(true);
    expect(project.has('test/integration/semantics/actors/admin.actor.ts')).toBe(true);
    expect(project.has('semantics')).toBe(false);
  });

  it('names each file from where the command runs, whatever --root says', () => {
    expect(started.stdout).toContain('test/integration/semantics/actors/customer.actor.ts');
    expect(fromTheRoot.stdout).toContain('test/integration/semantics/actors/admin.actor.ts');
  });
});

describe('generate warns of what the suite lacks for a declaration to work', () => {
  let project: ScratchProject;

  beforeAll(async () => {
    project = ScratchProject.create('generate-warnings', emptyProject());
    await semanticCucumber(project, 'generate', ...actorOf('customer:Human'), '--infra', 'back');
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('warns that a page in a back-end suite has no browser to be read through, and still writes it', async () => {
    const outcome = await semanticCucumber(project, 'generate', 'page', 'cart', '--route', '/cart', '--scope', 'main', '--access', 'authenticated');

    expect(outcome.exitCode).toBe(0);
    expect(project.has('semantics/pages/cart.page.ts')).toBe(true);
    expect(everythingPrinted(outcome)).toMatch(/⚠.*front\(\)/);
  });

  it('warns that a table has no database to be read from while init.ts declares none, and still writes it', async () => {
    const outcome = await semanticCucumber(project, 'generate', 'table', 'orders', '--db', 'orders');

    expect(outcome.exitCode).toBe(0);
    expect(project.has('semantics/systems/orders.db.ts')).toBe(true);
    expect(everythingPrinted(outcome)).toMatch(/⚠.*withDatabase/);
  });

  it('says nothing more once init.ts declares a database', async () => {
    project.write('semantics/init.ts', project.read('semantics/init.ts').replace("'http://localhost:3000' })", "'http://localhost:3000' }).withDatabase({ url: 'mysql://root@localhost:3306/shop' })"));

    const outcome = await semanticCucumber(project, 'generate', 'table', 'order_lines', '--db', 'orders');

    expect(outcome.exitCode).toBe(0);
    expect(everythingPrinted(outcome)).not.toContain('⚠');
  });

  it('says nothing of a page in a front-end suite', async () => {
    const front = ScratchProject.create('generate-front-page', emptyProject());

    const outcome = await semanticCucumber(front, 'generate', 'page', 'cart', '--route', '/cart', '--scope', 'main', '--access', 'authenticated', '--infra', 'front');

    expect(everythingPrinted(outcome)).not.toContain('⚠');
    front.remove();
  }, SCENARIO_TIMEOUT_MS);
});
