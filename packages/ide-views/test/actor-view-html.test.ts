import { describe, expect, it } from 'vitest';
import type { ActorView, Command } from '@semantic-cucumber/cucumber/lsp-protocol';

import { renderActorView } from '../src/actor-view-html';
import { ViewLinks } from '../src/view-links';

const reveal: Command<'semanticCucumber.reveal'> = { title: '', command: 'semanticCucumber.reveal', arguments: [{ location: { uri: 'file:///p/a.ts', range: { start: { line: 1, character: 0 }, end: { line: 1, character: 0 } } } }] };
const openActor: Command<'semanticCucumber.openView'> = { title: '', command: 'semanticCucumber.openView', arguments: [{ kind: 'actors', target: 'merchandiser' }] };

const CUSTOMER: ActorView = {
  title: 'Customer',
  actors: [
    {
      name: 'Customer',
      kind: 'Human',
      intention: 'actorHuman',
      declaration: { text: 'Customer', link: reveal },
      summary: '1 use case · 1 scenario · 1 feature',
      groups: [
        {
          useCases: [
            {
              title: 'List the orders',
              badge: { text: '1 scenario' },
              implementedBy: { text: 'implemented by', name: { text: 'listOrders', link: reveal } },
              routes: ['GET /v1/orders'],
              features: [{ feature: { text: 'features/orders.feature', link: reveal }, scenarios: [{ text: 'A customer lists their orders', link: reveal }] }],
            },
            { title: 'Archive an order', badge: { text: '⚠ no scenario', intention: 'warning' }, implementedBy: { text: 'implemented by', name: { text: 'archiveOrder' } }, routes: [], features: [], noScenario: 'No scenario plays it' },
          ],
        },
      ],
    },
  ],
  others: { heading: 'Other actors', actors: [{ name: { text: 'Merchandiser', link: openActor }, kind: 'Human', intention: 'actorHuman' }] },
};

describe('the actor view', () => {
  const links = new ViewLinks();
  const html = renderActorView(CUSTOMER, links);

  it('heads each actor with its kind, its class a link to its declaration, and what it does in numbers', () => {
    expect(html).toMatch(/<div class="actor-head"><h2[^>]*><svg class="actor-icon"[\s\S]*?<span>Customer<\/span><\/h2><span class="kind">Human<\/span><\/div>/);
    expect(html).toContain('<p class="class-name"><a href="#" data-command="0">Customer</a></p>');
    expect(html).toContain('<p class="summary">1 use case · 1 scenario · 1 feature</p>');
  });

  it('folds each use case under its title and badge: who implements it, its routes, its scenarios by feature', () => {
    expect(html).toContain('<summary><span class="action-title">List the orders</span> <span class="badge">1 scenario</span></summary>');
    expect(html).toContain('<p class="impl">implemented by <a href="#" data-command="1">listOrders</a></p>');
    expect(html).toContain('<p class="impl"><code>GET /v1/orders</code></p>');
    expect(html).toContain('<p class="feature"><a href="#" data-command="2">features/orders.feature</a></p><ul><li><a href="#" data-command="3">A customer lists their orders</a></li></ul>');
  });

  it('says a use case no scenario plays, its badge in the tone given', () => {
    expect(html).toContain('<span class="badge warning">⚠ no scenario</span>');
    expect(html).toContain('<p class="no-evidence">No scenario plays it</p>');
  });

  it('lists the other actors below, each opening its own view', () => {
    expect(html).toMatch(/<section class="others"><h3>Other actors<\/h3><ul><li><a href="#" data-command="4"><svg[\s\S]*?<span>Merchandiser<\/span><\/a><span class="kind">Human<\/span><\/li><\/ul><\/section>/);
    expect(links.commandAt(4)).toEqual(openActor);
  });

  it('says why it has nothing to show', () => {
    expect(renderActorView({ unavailable: 'No actor declared.' }, new ViewLinks())).toBe('<p class="empty">No actor declared.</p>');
  });

  it('groups the use cases under their domain when they fall in several', () => {
    const domains: ActorView = { ...CUSTOMER, actors: [{ ...CUSTOMER.actors[0]!, groups: [{ heading: 'orders', useCases: [] }, { heading: 'warehouses', useCases: [] }] }] };
    expect(renderActorView(domains, new ViewLinks())).toContain('<h3 class="domain">orders</h3><h3 class="domain">warehouses</h3>');
  });
});
