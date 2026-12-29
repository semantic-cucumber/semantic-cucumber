import { describe, expect, it } from 'vitest';
import { grants, requiredRight } from '../../../../src/entry-points/server/access/required-right';

const CONTROL = '/__semantic-cucumber';

describe('the right a request to the server needs', () => {
  it.each(['/', '/projects/orders/', '/applications/shop/model/0', CONTROL, `${CONTROL}/settings`, `${CONTROL}/tabs/orders`, '/open'])('is none to read %s', (route) => {
    expect(requiredRight(route, 'GET')).toBeUndefined();
  });

  it.each(['/projects/orders/run-stream', `${CONTROL}/run-log/orders/up.log`, `${CONTROL}/history-backfill/orders`])('is a page’s to read %s, which may show the secrets of an environment', (route) => {
    expect(requiredRight(route, 'GET')).toBe('page');
  });

  it.each([
    '/settings',
    '/run',
    '/stop',
    '/projects/orders/run',
    '/projects/orders/stop',
    `${CONTROL}/sequence-trace/orders`,
    `${CONTROL}/domain-tags/orders`,
    `${CONTROL}/history-backfill/orders`,
    `${CONTROL}/applications`,
    `${CONTROL}/applications/refused`,
    `${CONTROL}/hub`,
    `${CONTROL}/hub/publish`,
    `${CONTROL}/hub/wire`,
    `${CONTROL}/hub/fetch`,
    `${CONTROL}/hub/news`,
    `${CONTROL}/hub/guide`,
    `${CONTROL}/hub/diagnose`,
    `${CONTROL}/projects/forget`,
    `${CONTROL}/projects/remember`,
  ])('is a page’s for the button that posts to %s', (route) => {
    expect(requiredRight(route, 'POST')).toBe('page');
  });

  it.each([`${CONTROL}/projects`, `${CONTROL}/stop`, `${CONTROL}/tickets`])('is a command’s to post to %s', (route) => {
    expect(requiredRight(route, 'POST')).toBe('command');
  });

  it.each([`${CONTROL}/presence`, `${CONTROL}/page-key`, `${CONTROL}/history-changes/orders`])('is none to ask %s, which changes nothing', (route) => {
    expect(requiredRight(route, 'POST')).toBeUndefined();
  });

  it.each([
    ['POST', `${CONTROL}/added-later`],
    ['POST', '/'],
    ['PUT', '/settings'],
    ['DELETE', '/projects/orders/run'],
  ])('is a command’s for %s %s, an action no list names', (method, route) => {
    expect(requiredRight(route, method)).toBe('command');
  });
});

describe('what a right allows', () => {
  it('lets a command do all a page does, and a page nothing of a command', () => {
    expect([grants('command', 'page'), grants('command', 'command'), grants('page', 'page')]).toEqual([true, true, true]);
    expect([grants('page', 'command'), grants(undefined, 'page'), grants(undefined, 'command')]).toEqual([false, false, false]);
  });

  it('lets anyone do what needs none', () => {
    expect(grants(undefined, undefined)).toBe(true);
  });
});
