import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { completeRequest, ExclusiveArgumentsError, InvalidArgumentError, MissingArgumentError, MissingOneOfError, PageRouteError, PageScopeError } from '../../../../src/entry-points/cli/generate/questions';
import type { SemanticsLayout } from '../../../../src/authoring/templates/layout';
import { scriptedPrompter } from './fixtures';

const translate = createTranslator(CATALOGS.en, 'en');
const layout: SemanticsLayout = {
  semanticsDir: '/p/semantics',
  initFile: '/p/semantics/init.ts',
  domains: ['ordering'],
  databaseViews: [{ name: 'orders', domain: 'ordering', file: '/p/semantics/domains/ordering/views/orders.db.ts' }],
};

describe('completing what the command line left out', () => {
  it('asks only for what is missing', async () => {
    const prompter = scriptedPrompter(['/tasks']);
    const request = await completeRequest({ kind: 'page', name: 'tasks', scope: 'main', access: 'authenticated' }, layout, translate, prompter);

    expect(request).toEqual({ kind: 'page', name: 'tasks', route: '/tasks', scope: { css: 'main' }, access: 'authenticated' });
    expect(prompter.asked).toEqual([translate('generate.ask.route')]);
  });

  it('refuses the route of a page not written from its first /, with the route to write', async () => {
    await expect(completeRequest({ kind: 'page', name: 'order', route: 'orders/:orderId', access: 'authenticated' }, layout, translate)).rejects.toEqual(
      new PageRouteError('orders/:orderId', '/orders/:orderId'),
    );
  });

  it('refuses a missing value by its argument when nothing can ask for it', async () => {
    await expect(completeRequest({ kind: 'page', name: 'tasks' }, layout, translate)).rejects.toEqual(new MissingArgumentError('--route'));
  });

  // No default is right for every page: who may see it is the author's to say.
  it('asks what a page shows, who may see it or the refusal it is, and refuses to guess it when nothing can ask', async () => {
    const prompter = scriptedPrompter(['public']);
    const request = await completeRequest({ kind: 'page', name: 'tasks', route: '/tasks', scope: 'main' }, layout, translate, prompter);

    expect(request).toEqual({ kind: 'page', name: 'tasks', route: '/tasks', scope: { css: 'main' }, access: 'public' });
    expect(prompter.asked).toEqual([translate('generate.ask.pageShown', { page: 'tasks' })]);
    await expect(completeRequest({ kind: 'page', name: 'tasks', route: '/tasks', scope: 'main' }, layout, translate)).rejects.toEqual(new MissingOneOfError('--access', '--role'));
  });

  it('refuses an access a page does not declare, a sign-in being a public page', async () => {
    await expect(completeRequest({ kind: 'page', name: 'login', route: '/login', scope: 'main', access: 'login' }, layout, translate)).rejects.toBeInstanceOf(InvalidArgumentError);
  });

  it('refuses a value outside the allowed ones, naming them', async () => {
    await expect(
      completeRequest({ kind: 'table', name: 'orders', view: 'orders', store: 'redis' }, layout, translate),
    ).rejects.toBeInstanceOf(InvalidArgumentError);
  });

  it('reads a value however it is cased', async () => {
    const request = await completeRequest({ kind: 'table', name: 'orders', view: 'orders', store: 'SQL' }, layout, translate);
    expect(request).toMatchObject({ store: 'sql' });
  });

  it('defaults the optional values of a system outside a terminal: a transverse external API', async () => {
    expect(await completeRequest({ kind: 'system', name: 'customers' }, layout, translate)).toEqual({
      kind: 'system',
      name: 'customers',
      family: 'ExternalAPI',
      withBehaviour: false,
    });
  });

  it('asks of a mailbox, as of any system, whether it has behaviour of its own', async () => {
    const prompter = scriptedPrompter([false, 'ordering']);
    const request = await completeRequest({ kind: 'system', name: 'outbox', family: 'mailbox' }, layout, translate, prompter);
    expect(request).toEqual({ kind: 'system', name: 'outbox', family: 'Mailbox', withBehaviour: false, domain: 'ordering' });
  });

  it('places a table in an existing view, in that view’s domain', async () => {
    const prompter = scriptedPrompter(['orders']);
    const request = await completeRequest({ kind: 'table', name: 'order_lines' }, layout, translate, prompter);
    expect(request).toEqual({ kind: 'table', table: 'order_lines', view: 'orders', domain: 'ordering' });
  });

  it('offers the page route derived from its name', async () => {
    const prompter = scriptedPrompter(['/task-detail']);
    expect(await completeRequest({ kind: 'page', name: 'task detail', scope: 'main', access: 'public' }, layout, translate, prompter)).toEqual({
      kind: 'page',
      name: 'task detail',
      route: '/task-detail',
      scope: { css: 'main' },
      access: 'public',
    });
  });
});

describe('the scope of a generated page', () => {
  it('is the element given by its CSS selector', async () => {
    const request = await completeRequest({ kind: 'page', name: 'cart', route: '/cart', scope: ' app-cart-page ', access: 'public' }, layout, translate);
    expect(request).toMatchObject({ scope: { css: 'app-cart-page' } });
  });

  it('is the whole screen when said so', async () => {
    const request = await completeRequest({ kind: 'page', name: 'sign in', route: '/sign-in', wholeScreen: true, access: 'public' }, layout, translate);
    expect(request).toMatchObject({ scope: { wholeScreen: true } });
  });

  it('is refused when both are given', async () => {
    await expect(completeRequest({ kind: 'page', name: 'cart', route: '/cart', scope: 'main', wholeScreen: true, access: 'public' }, layout, translate)).rejects.toEqual(
      new ExclusiveArgumentsError('--scope', '--whole-screen'),
    );
  });

  // No container is right for every front: guessed, a wrong one would compile and no error would show it.
  it('is never guessed when nothing can ask for it', async () => {
    await expect(completeRequest({ kind: 'page', name: 'cart', route: '/cart', access: 'public' }, layout, translate)).rejects.toEqual(
      new MissingOneOfError('--scope', '--whole-screen'),
    );
  });

  it('is asked in a terminal, the element first, then its selector', async () => {
    const prompter = scriptedPrompter(['element', 'app-cart-page']);
    const request = await completeRequest({ kind: 'page', name: 'cart', route: '/cart', access: 'public' }, layout, translate, prompter);

    expect(request).toMatchObject({ scope: { css: 'app-cart-page' } });
    expect(prompter.asked).toEqual([translate('generate.ask.pageScope', { page: 'cart' }), translate('generate.ask.pageScopeSelector')]);
  });

  it('is asked in a terminal as the whole screen, with no selector to type', async () => {
    const prompter = scriptedPrompter(['wholeScreen']);
    const request = await completeRequest({ kind: 'page', name: 'sign in', route: '/sign-in', access: 'public' }, layout, translate, prompter);

    expect(request).toMatchObject({ scope: { wholeScreen: true } });
  });

  it('is refused when its selector uses a syntax only a test engine understands', async () => {
    await expect(completeRequest({ kind: 'page', name: 'cart', route: '/cart', scope: 'main >> .cart', access: 'public' }, layout, translate)).rejects.toEqual(
      new PageScopeError('main >> .cart', '>>'),
    );
  });
});
