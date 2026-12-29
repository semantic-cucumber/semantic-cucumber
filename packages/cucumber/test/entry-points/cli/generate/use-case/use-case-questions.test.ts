import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { InvalidArgumentError, MissingArgumentError, type Choice, type InputOptions, type Prompter } from '../../../../../src/entry-points/cli/generate/questions';
import { completeUseCase, RouteOnScreenError, UseCaseNameTakenError } from '../../../../../src/entry-points/cli/generate/use-case/use-case-questions';
import { describeError } from '../../../../../src/entry-points/cli/generate/command';
import type { UseCaseProject } from '../../../../../src/entry-points/cli/generate/use-case/use-case-project';
import type { RouteChoice } from '../../../../../src/entry-points/cli/generate/use-case/route-tree';

const translate = createTranslator(CATALOGS.en, 'en');

const SHOP: UseCaseProject = {
  started: true,
  domains: ['catalog', 'ordering'],
  useCases: [{ name: 'listOrders', file: '/shop/semantics/domains/ordering/use-cases.ts', routes: ['GET /orders'] }],
  routes: ['GET /orders', 'POST /orders', 'DELETE /orders/:id'],
  events: [
    { name: 'stockShortage', file: '/shop/semantics/messages/inventory.ts', id: 'StockShortage', topic: 'inventory', producer: 'inventory' },
    { name: 'parcelShipped', file: '/shop/semantics/messages/shipping.ts', id: 'ParcelShipped', topic: 'shipments', producer: 'shipping' },
  ],
  factories: [],
  pages: [],
  onScreen: false,
  actors: ['customer', 'merchandiser'],
};

interface Question {
  readonly message: string;
  readonly choices?: readonly Choice<string>[];
  readonly routes?: readonly RouteChoice[];
  readonly defaultValue?: string;
  readonly editable?: boolean;
  readonly refusals: string[];
}

/** Answers in order; an empty answer to a question with a default takes it, as Enter does; a refused answer is retried with the next one. */
function answering(answers: readonly (string | readonly string[])[]): Prompter & { readonly questions: Question[] } {
  const queue = [...answers];
  const questions: Question[] = [];
  const next = (question: Question) => {
    questions.push(question);
    const answer = queue.shift();
    if (answer === undefined) throw new Error(`Unexpected question: ${question.message}`);
    return answer;
  };
  return {
    questions,
    select: async <T extends string>(message: string, choices: readonly Choice<T>[], defaultValue?: T) => {
      const chosen = next({ message, choices, refusals: [], ...(defaultValue === undefined ? {} : { defaultValue }) });
      return (chosen === '' && defaultValue !== undefined ? defaultValue : chosen) as T;
    },
    route: async (message: string, routes: readonly RouteChoice[]) => {
      const chosen = next({ message, routes, refusals: [] }) as string;
      return chosen === '' ? undefined : chosen;
    },
    choose: async <T extends string>(message: string, choices: readonly Choice<T>[], options?: { readonly validate?: (values: readonly T[]) => string | undefined }) => {
      const question: Question = { message, choices, refusals: [] };
      for (;;) {
        const ticked = next(question) as T[];
        const refusal = options?.validate?.(ticked);
        if (refusal === undefined) return ticked;
        question.refusals.push(refusal);
      }
    },
    input: async (message: string, defaultValue?: string, options?: InputOptions) => {
      const question: Question = { message, refusals: [], ...(defaultValue === undefined ? {} : { defaultValue }), ...(options?.editable === undefined ? {} : { editable: options.editable }) };
      for (;;) {
        const typed = next(question) as string;
        const value = typed === '' && defaultValue !== undefined ? defaultValue : typed;
        const refusal = options?.validate?.(value);
        if (refusal === undefined) return value;
        question.refusals.push(refusal);
      }
    },
    confirm: async (message: string) => next({ message, refusals: [] }) === 'y',
    browse: async () => undefined,
  };
}

function questionOf(prompter: { readonly questions: Question[] }, text: string): Question | undefined {
  return prompter.questions.find((question) => question.message.includes(text));
}

describe('a use case asked in a terminal', () => {
  it('asks its description first, then proposes the name it gives, ready to edit, which Enter accepts', async () => {
    const prompter = answering(['Place an order', '', 'ordering', 'http', 'POST /orders', 'authenticated']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    expect(prompter.questions[0]?.message).toContain('What does the use case do');
    expect(prompter.questions[0]?.message).toContain('(e.g. Place an order)');
    expect(prompter.questions[1]?.message).toContain('Its name');
    expect(prompter.questions[1]?.defaultValue).toBe('placeOrder');
    expect(prompter.questions[1]?.editable).toBe(true);
    expect(answers).toEqual({
      description: 'Place an order',
      name: 'placeOrder',
      domain: 'ordering',
      trigger: { kind: 'http', route: 'POST /orders', access: 'authenticated' },
    });
  });

  it('takes another name typed in place of the one proposed', async () => {
    const prompter = answering(['Passer une commande', 'placeOrder', 'ordering', 'http', 'POST /orders', 'authenticated', 'n']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    expect(prompter.questions[1]?.defaultValue).toBe('passerCommande');
    expect(answers.name).toBe('placeOrder');
    expect(answers.description).toBe('Passer une commande');
  });

  it('refuses a name another use case has, saying where, and one that is not a name', async () => {
    const prompter = answering(['List the orders', '', 'list orders', 'listAllOrders', 'ordering', 'http', 'POST /orders', 'authenticated', 'n']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    const refusals = questionOf(prompter, 'Its name')?.refusals ?? [];
    expect(refusals[0]).toContain('listOrders');
    expect(refusals[0]).toContain('/shop/semantics/domains/ordering/use-cases.ts');
    expect(refusals[1]).toContain('letters');
    expect(answers.name).toBe('listAllOrders');
  });

  it('refuses an empty description', async () => {
    const prompter = answering(['', 'Place an order', '', 'ordering', 'http', 'POST /orders', 'authenticated', 'n']);

    await completeUseCase({}, SHOP, translate, prompter);

    expect(prompter.questions[0]?.refusals).toHaveLength(1);
  });

  it('offers the domains of the project, and a new one', async () => {
    const prompter = answering(['Ship an order', '', '\u0000new', 'shipping', 'http', 'POST /orders', 'authenticated', 'n']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    expect(questionOf(prompter, 'Which domain')?.choices?.map((choice) => choice.value)).toEqual(['catalog', 'ordering', '\u0000new']);
    expect(answers.domain).toBe('shipping');
  });

  it('offers the routes of the inventory, saying which use case already declares one', async () => {
    const prompter = answering(['Place an order', '', 'ordering', 'http', 'POST /orders', 'authenticated', 'n']);

    await completeUseCase({}, SHOP, translate, prompter);

    expect(questionOf(prompter, 'Which route')?.routes).toEqual([
      { route: 'GET /orders', declaredBy: 'listOrders' },
      { route: 'POST /orders' },
      { route: 'DELETE /orders/:id' },
    ]);
  });

  it('asks the route typed when it is not in the inventory, and refuses one that is not a method and a path', async () => {
    const prompter = answering(['Archive an order', '', 'ordering', 'http', '', 'archive', 'POST /orders/:id/archive', 'authenticated', 'n']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    expect(questionOf(prompter, 'The route')?.refusals).toHaveLength(1);
    expect(answers.trigger).toMatchObject({ route: 'POST /orders/:id/archive' });
  });

  // tsoa and OpenAPI write {orderId}: left as it is, the call would go to the literal path, its params never sent.
  it('writes a route given with {param} as the library declares it, with :param', async () => {
    const answers = await completeUseCase({ description: 'Archive an order', domain: 'ordering', route: 'POST /orders/{orderId}/archive', access: 'authenticated' }, SHOP, translate);

    expect(answers.trigger).toMatchObject({ kind: 'http', route: 'POST /orders/:orderId/archive' });
  });

  it('writes a route typed with {param} with :param too', async () => {
    const prompter = answering(['Place an order', '', 'ordering', 'http', 'POST /orders/{orderId}/lines', 'authenticated', 'n']);

    const answers = await completeUseCase({}, { ...SHOP, routes: undefined }, translate, prompter);

    expect(answers.trigger).toMatchObject({ kind: 'http', route: 'POST /orders/:orderId/lines' });
  });

  it('asks the route typed straight away in a project without an inventory', async () => {
    const prompter = answering(['Place an order', '', 'ordering', 'http', 'POST /orders', 'authenticated', 'n']);

    const answers = await completeUseCase({}, { ...SHOP, routes: undefined }, translate, prompter);

    expect(answers.trigger).toMatchObject({ kind: 'http', route: 'POST /orders' });
  });

  it('asks what triggers it even in a project that declares no message yet: one can be created', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', 'inventory', 'inventory', 'StockLow', '']);

    const answers = await completeUseCase({}, { ...SHOP, events: [] }, translate, prompter);

    expect(questionOf(prompter, 'What triggers it')).toBeDefined();
    expect(questionOf(prompter, 'Which message')).toBeUndefined();
    expect(answers.trigger).toMatchObject({ kind: 'event', newEvent: { producer: 'inventory' } });
  });

  it('asks which message, and neither access nor actors, for a use case a message triggers', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', 'stockShortage']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    expect(answers.trigger).toEqual({ kind: 'event', event: 'stockShortage' });
    expect(questionOf(prompter, 'Who may call it')).toBeUndefined();
  });

  it('groups the declared messages by the service that publishes them, then offers a new one', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', 'stockShortage']);

    await completeUseCase({}, SHOP, translate, prompter);

    const choices = questionOf(prompter, 'Which message')?.choices ?? [];
    expect(choices.map((choice) => [choice.value, choice.group])).toEqual([
      ['stockShortage', 'inventory'],
      ['parcelShipped', 'shipping'],
      ['\u0000new', undefined],
    ]);
    expect(choices[0]?.description).toContain('StockShortage');
  });

  it('creates a message: its producer, its topic among the producer’s, its name on the wire, its constant proposed', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', '\u0000new', 'inventory', 'inventory', 'StockLow', '']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    expect(questionOf(prompter, 'Which service publishes it')?.choices?.map((choice) => choice.value)).toEqual(['inventory', 'shipping', '\u0000new']);
    expect(questionOf(prompter, 'Its topic')?.choices?.map((choice) => choice.value)).toEqual(['inventory', '\u0000new']);
    expect(questionOf(prompter, 'Its constant')?.defaultValue).toBe('stockLow');
    expect(answers.trigger).toEqual({ kind: 'event', event: 'stockLow', newEvent: { producer: 'inventory', topic: 'inventory', id: 'StockLow', name: 'stockLow' } });
  });

  it('creates a message of a new producer, its topic typed', async () => {
    const prompter = answering(['Notify a carrier', '', 'catalog', 'event', '\u0000new', '\u0000new', 'carrier', 'pickups', 'PickupBooked', '']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    expect(answers.trigger).toMatchObject({ newEvent: { producer: 'carrier', topic: 'pickups', id: 'PickupBooked', name: 'pickupBooked' } });
  });

  it('refuses a message already declared at the same address, and a constant already taken', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', '\u0000new', 'inventory', 'inventory', 'StockShortage', 'StockLow', 'stockShortage', 'stockLow']);

    await completeUseCase({}, SHOP, translate, prompter);

    expect(questionOf(prompter, 'Its name on the wire')?.refusals[0]).toContain('stockShortage');
    expect(questionOf(prompter, 'Its constant')?.refusals).toHaveLength(1);
  });

  it('asks the message format only among several the channels declare', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', '\u0000new', 'inventory', 'inventory', 'StockLow', '', 'avro']);

    const factories = [
      { name: 'avro', written: 'avro: avroEncoder', file: '/shop/semantics/init.ts', line: 12 },
      { name: 'json', written: 'json: (eventName, payload) => ({ type: eventName, payload })', file: '/shop/semantics/init.ts', line: 12 },
    ];

    const answers = await completeUseCase({}, { ...SHOP, factories }, translate, prompter);

    const question = questionOf(prompter, 'Which factory builds its message');
    expect(question?.message).toContain('turns what the scenario writes into the message sent');
    expect(question?.choices?.[1]?.description).toBe('json: (eventName, payload) => ({ type: eventName, payload })\n/shop/semantics/init.ts:12');
    expect(answers.trigger).toMatchObject({ newEvent: { factory: 'avro' } });
  });

  it('shows under each factory its own entry, then the function it names: factories sharing one function still read apart', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', '\u0000new', 'inventory', 'inventory', 'StockLow', '', 'json']);
    const stamp = 'const stamp = (eventName: string, payload: unknown) => ({ ...(payload as object), type: eventName });';
    const factories = [
      { name: 'avro', written: 'avro: stamp', code: stamp, file: '/shop/semantics/init.ts', line: 12 },
      { name: 'json', written: 'json: stamp', code: stamp, file: '/shop/semantics/init.ts', line: 12 },
    ];

    await completeUseCase({}, { ...SHOP, factories }, translate, prompter);

    const choices = questionOf(prompter, 'Which factory builds its message')?.choices;
    expect(choices?.[0]?.description).toBe(`avro: stamp\n${stamp}\n/shop/semantics/init.ts:12`);
    expect(choices?.[1]?.description).toBe(`json: stamp\n${stamp}\n/shop/semantics/init.ts:12`);
  });

  it('recommends the factory named as the service that publishes the message, chosen by Enter', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', '\u0000new', 'inventory', 'inventory', 'StockLow', '', '']);
    const factories = [
      { name: 'shipping', written: 'shipping: stamp', file: '/shop/semantics/init.ts', line: 12 },
      { name: 'inventory', written: 'inventory: stamp', file: '/shop/semantics/init.ts', line: 12 },
    ];

    const answers = await completeUseCase({}, { ...SHOP, factories }, translate, prompter);

    const question = questionOf(prompter, 'Which factory builds its message');
    expect(question?.defaultValue).toBe('inventory');
    expect(question?.choices?.map((choice) => choice.name)).toEqual(['shipping', 'inventory (recommended)']);
    expect(answers.trigger).toMatchObject({ newEvent: { factory: 'inventory' } });
  });

  it('recommends rather the factory the other messages of that service already name', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', '\u0000new', 'inventory', 'inventory', 'StockLow', '', '']);
    const events = [{ ...SHOP.events[0]!, factory: 'avro' }, SHOP.events[1]!];
    const factories = [
      { name: 'avro', written: 'avro: avroEncoder', file: '/shop/semantics/init.ts', line: 12 },
      { name: 'inventory', written: 'inventory: stamp', file: '/shop/semantics/init.ts', line: 12 },
    ];

    const answers = await completeUseCase({}, { ...SHOP, events, factories }, translate, prompter);

    expect(questionOf(prompter, 'Which factory builds its message')?.choices?.map((choice) => choice.name)).toEqual(['avro (recommended)', 'inventory']);
    expect(answers.trigger).toMatchObject({ newEvent: { factory: 'avro' } });
  });

  it('recommends no factory when nothing ties one to the service', async () => {
    const prompter = answering(['Reorder the missing stock', '', 'catalog', 'event', '\u0000new', 'inventory', 'inventory', 'StockLow', '', 'json']);
    const factories = [
      { name: 'avro', written: 'avro: avroEncoder', file: '/shop/semantics/init.ts', line: 12 },
      { name: 'json', written: 'json: stamp', file: '/shop/semantics/init.ts', line: 12 },
    ];

    await completeUseCase({}, { ...SHOP, factories }, translate, prompter);

    const question = questionOf(prompter, 'Which factory builds its message');
    expect(question?.defaultValue).toBeUndefined();
    expect(question?.choices?.map((choice) => choice.name)).toEqual(['avro', 'json']);
  });

  // Any actor may try a use case: none is ticked to play it, and its When takes {actor}. An actor is declared apart.
  it('asks which actors play it of nobody, nor declares any with it', async () => {
    const prompter = answering(['Place an order', '', 'ordering', 'http', 'POST /orders', 'authenticated']);

    const answers = await completeUseCase({}, SHOP, translate, prompter);

    expect(questionOf(prompter, 'Which actors can play it')).toBeUndefined();
    expect(questionOf(prompter, 'Declare a new actor with it')).toBeUndefined();
    expect(answers.trigger).toEqual({ kind: 'http', route: 'POST /orders', access: 'authenticated' });
  });

});

describe('a use case in a project its features do not split into domains', () => {
  it('asks no domain: its use cases are the project\'s', async () => {
    const prompter = answering(['Place an order', '', 'http', 'POST /orders', 'authenticated', 'n']);

    const answers = await completeUseCase({}, { ...SHOP, domains: [] }, translate, prompter);

    expect(questionOf(prompter, 'Which domain')).toBeUndefined();
    expect(answers.domain).toBeUndefined();
  });
});

describe('a use case in a project that has no init.ts yet', () => {
  const UNSTARTED: UseCaseProject = { ...SHOP, started: false, actors: [] };
  const GIVEN = { description: 'Place an order', domain: 'ordering', route: 'POST /orders', access: 'authenticated' };

  it('starts it on the infrastructure and the address given', async () => {
    const answers = await completeUseCase({ ...GIVEN, infra: 'back', baseUrl: 'http://localhost:8080' }, UNSTARTED, translate);

    expect(answers.init).toEqual({ infra: 'back', baseUrl: 'http://localhost:8080' });
  });

  it('refuses without --infra outside a terminal', async () => {
    await expect(completeUseCase(GIVEN, UNSTARTED, translate)).rejects.toEqual(new MissingArgumentError('--infra'));
  });

  it('starts nothing in a project that has one', async () => {
    expect((await completeUseCase({ ...GIVEN, infra: 'back' }, SHOP, translate)).init).toBeUndefined();
  });
});

describe('a use case given by options, outside a terminal', () => {
  const GIVEN = { description: 'Place an order', domain: 'ordering', route: 'POST /orders', access: 'authenticated' };

  it('takes the name its description gives, unless --name says another', async () => {
    expect((await completeUseCase(GIVEN, SHOP, translate)).name).toBe('placeOrder');
    expect((await completeUseCase({ ...GIVEN, name: 'createOrder' }, SHOP, translate)).name).toBe('createOrder');
  });

  it('creates a message given as producer:topic:Message', async () => {
    const answers = await completeUseCase({ description: 'Reorder the missing stock', domain: 'catalog', newEvent: 'inventory:inventory:StockLow' }, SHOP, translate);

    expect(answers.trigger).toEqual({ kind: 'event', event: 'stockLow', newEvent: { producer: 'inventory', topic: 'inventory', id: 'StockLow', name: 'stockLow' } });
  });

  it('refuses a new message that is not producer:topic:Message, or already declared', async () => {
    const given = { description: 'Reorder the missing stock', domain: 'catalog' };

    await expect(completeUseCase({ ...given, newEvent: 'inventory:StockLow' }, SHOP, translate)).rejects.toBeInstanceOf(InvalidArgumentError);
    await expect(completeUseCase({ ...given, newEvent: 'inventory:inventory:StockShortage' }, SHOP, translate)).rejects.toBeInstanceOf(InvalidArgumentError);
  });

  it('takes a message', async () => {
    const answers = await completeUseCase({ description: 'Reorder the missing stock', domain: 'catalog', event: 'stockShortage' }, SHOP, translate);

    expect(answers.trigger).toEqual({ kind: 'event', event: 'stockShortage' });
  });

  it.each([
    ['--description', { ...GIVEN, description: undefined }],
    ['--domain', { ...GIVEN, domain: undefined }],
    ['--route', { ...GIVEN, route: undefined }],
    ['--access', { ...GIVEN, access: undefined }],
  ])('refuses without %s', async (argument, given) => {
    await expect(completeUseCase(given, SHOP, translate)).rejects.toEqual(new MissingArgumentError(argument));
  });

  it('names no actor in a project that declares some: any of them may play it', async () => {
    const answers = await completeUseCase(GIVEN, SHOP, translate);

    expect(answers.trigger).toEqual({ kind: 'http', route: 'POST /orders', access: 'authenticated' });
  });

  it('refuses an access, a message or a route it does not know', async () => {
    await expect(completeUseCase({ ...GIVEN, access: 'private' }, SHOP, translate)).rejects.toBeInstanceOf(InvalidArgumentError);
    await expect(completeUseCase({ ...GIVEN, route: undefined, event: 'stockLow' }, SHOP, translate)).rejects.toBeInstanceOf(InvalidArgumentError);
    await expect(completeUseCase({ ...GIVEN, route: 'orders' }, SHOP, translate)).rejects.toBeInstanceOf(InvalidArgumentError);
  });

  it('refuses a name another use case has', async () => {
    await expect(completeUseCase({ ...GIVEN, description: 'List the orders' }, SHOP, translate)).rejects.toBeInstanceOf(UseCaseNameTakenError);
  });
});

const STOREFRONT: UseCaseProject = {
  ...SHOP,
  onScreen: true,
  pages: [
    { name: 'CartPage', route: '/cart', file: '/shop/semantics/pages/cart.page.ts' },
    { name: 'OrderPage', route: '/orders/:orderId', file: '/shop/semantics/pages/order.page.ts' },
  ],
};

describe('a use case played on the screen', () => {
  // A front serves no route: its HTTP calls are what its gestures cause, checked on the mocks, never what a test calls.
  it('offers the screen in place of an HTTP call in a project that declares pages, a message still', async () => {
    const back = answering(['Place an order', '', 'ordering', 'http', 'POST /orders', 'authenticated', 'n']);
    await completeUseCase({}, SHOP, translate, back);
    expect(questionOf(back, 'What triggers it')?.choices?.map((choice) => choice.value)).toEqual(['http', 'event']);

    const front = answering(['Cancel an order', '', 'ordering', 'ui', 'OrderPage', 'authenticated', 'n']);
    await completeUseCase({}, STOREFRONT, translate, front);
    expect(questionOf(front, 'What triggers it')?.choices?.map((choice) => choice.value)).toEqual(['ui', 'event']);
  });

  it('refuses a route in a project that declares pages, pointing to --page', async () => {
    const refused = completeUseCase({ description: 'Cancel an order', domain: 'ordering', route: 'DELETE /orders/:id', access: 'authenticated' }, STOREFRONT, translate);

    await expect(refused).rejects.toBeInstanceOf(RouteOnScreenError);
    expect(describeError(await refused.catch((error: unknown) => error), translate)).toBe(
      '✖ This project declares pages: its actors play their use cases on the screen. Give --page <Page> in place of --route.',
    );
  });

  // init writes the pages of refusal of a front whose grid may hold no page yet: the project is a front all the same.
  it('plays on the screen a project that declares only pages a refusal lands on, and says to declare the page to open', async () => {
    const refusalsOnly: UseCaseProject = { ...SHOP, onScreen: true, pages: [] };

    await expect(completeUseCase({ description: 'Cancel an order', domain: 'ordering', route: 'DELETE /orders/:id' }, refusalsOnly, translate)).rejects.toBeInstanceOf(RouteOnScreenError);
    const refused = completeUseCase({}, refusalsOnly, translate, answering(['Cancel an order', '', 'ordering', 'ui']));
    expect(describeError(await refused.catch((error: unknown) => error), translate)).toContain('generate page');
  });

  it('misses --page, not --route, outside a terminal in a project that declares pages', async () => {
    await expect(completeUseCase({ description: 'Cancel an order', domain: 'ordering' }, STOREFRONT, translate)).rejects.toEqual(new MissingArgumentError('--page'));
  });

  it('asks the page it opens among those declared, then who may play it', async () => {
    const prompter = answering(['Cancel an order', '', 'ordering', 'ui', 'OrderPage', 'authenticated', 'n']);

    const answers = await completeUseCase({}, STOREFRONT, translate, prompter);

    expect(questionOf(prompter, 'Which page does it open first')?.choices?.map((choice) => [choice.value, choice.description])).toEqual([
      ['CartPage', '/cart'],
      ['OrderPage', '/orders/:orderId'],
    ]);
    expect(questionOf(prompter, 'Who may play it')?.choices?.map((choice) => choice.description)).toEqual([
      'The user is signed in',
      'The user is signed in and has a particular right',
      'Anyone, signed in or not',
      'Signs the user in',
    ]);
    expect(answers.trigger).toEqual({ kind: 'ui', page: 'OrderPage', route: '/orders/:orderId', access: 'authenticated' });
  });

  it('takes the page given, without asking what triggers it', async () => {
    const answers = await completeUseCase({ description: 'Cancel an order', domain: 'ordering', page: 'OrderPage', access: 'authenticated' }, STOREFRONT, translate);

    expect(answers.trigger).toEqual({ kind: 'ui', page: 'OrderPage', route: '/orders/:orderId', access: 'authenticated' });
  });

  it('refuses a page the project does not declare', async () => {
    await expect(completeUseCase({ description: 'Cancel an order', domain: 'ordering', page: 'Orderpage', access: 'authenticated' }, STOREFRONT, translate)).rejects.toBeInstanceOf(
      InvalidArgumentError,
    );
  });
});
