import { describe, expect, it } from 'vitest';
import { tagsOfDomains, withOpenApiTags } from '../../../../src/model/facts/project/domain-tags';

describe('the tags of the routes a router gives, taken from an OpenAPI document', () => {
  it('gives a route of the router the tag of the same route in the document, {id} and :id being one parameter', () => {
    const router = [{ method: 'POST', path: '/v1/stock-alerts/:orderId' }, { method: 'GET', path: '/v1/stock-alerts' }];
    const document = [{ method: 'post', path: '/v1/stock-alerts/{orderId}', tag: 'stock-alerts' }, { method: 'GET', path: '/v1/stock-alerts', tag: 'stock-alerts' }];

    expect(withOpenApiTags(router, document)).toEqual([
      { method: 'POST', path: '/v1/stock-alerts/:orderId', tag: 'stock-alerts' },
      { method: 'GET', path: '/v1/stock-alerts', tag: 'stock-alerts' },
    ]);
  });

  it('leaves without a tag a route the document hides, or one it has under another method', () => {
    const router = [{ method: 'DELETE', path: '/v1/stock-alerts/:orderId' }, { method: 'GET', path: '/v1/internal/purge' }];
    const document = [{ method: 'POST', path: '/v1/stock-alerts/{orderId}', tag: 'stock-alerts' }];

    expect(withOpenApiTags(router, document)).toEqual(router);
  });
});

describe('the tags of a domain', () => {
  const tags = ['stock-alerts', 'order', 'summer-sale', 'clearance', 'Notification'];

  it('associates a domain with the tag of the same name, case, dashes and underscores ignored', () => {
    expect(tagsOfDomains(['stockAlerts', 'order', 'notification', 'promotions'], tags, {})).toEqual(
      new Map([
        ['stockAlerts', ['stock-alerts']],
        ['order', ['order']],
        ['notification', ['Notification']],
        ['promotions', []],
      ]),
    );
  });

  it('takes the tags a domain declares instead of the one of its name', () => {
    const declared = { promotions: ['summer-sale', 'clearance'], order: [] };

    expect(tagsOfDomains(['promotions', 'order'], tags, declared)).toEqual(
      new Map([
        ['promotions', ['summer-sale', 'clearance']],
        ['order', []],
      ]),
    );
  });
});
