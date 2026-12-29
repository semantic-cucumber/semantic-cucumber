import { describe, expect, it } from 'vitest';
import { ServerAccess } from '../../../../src/entry-points/server/access/server-access';

const TEN_MINUTES = 10 * 60_000;

describe('what lets a request act on the server', () => {
  let clock = 0;
  const access = () => new ServerAccess('the-token', () => clock);

  it('tells the command that holds the token from the page that holds the page key', () => {
    const server = access();
    const pageKey = server.pageKeyFor(server.ticket());

    expect(server.rightOf('the-token')).toBe('command');
    expect(server.rightOf(pageKey)).toBe('page');
  });

  it.each([undefined, '', 'the-toke', 'the-token ', 'another-one'])('gives no right to %j', (presented) => {
    expect(access().rightOf(presented)).toBeUndefined();
  });

  it('gives no right to the page key of another server', () => {
    const other = new ServerAccess('another-token');

    expect(access().rightOf(other.pageKeyFor(other.ticket()))).toBeUndefined();
  });

  it('opens the page once with a ticket, and refuses it the second time', () => {
    const server = access();
    const ticket = server.ticket();

    expect(server.pageKeyFor(ticket)).toBeDefined();
    expect(server.pageKeyFor(ticket)).toBeUndefined();
  });

  it('refuses a ticket past its lifetime', () => {
    clock = 0;
    const server = access();
    const [inTime, late] = [server.ticket(), server.ticket()];

    clock = TEN_MINUTES - 1;
    expect(server.pageKeyFor(inTime)).toBeDefined();
    clock = TEN_MINUTES;
    expect(server.pageKeyFor(late)).toBeUndefined();
  });

  it.each(['made-up', '', undefined, 3, { ticket: 'x' }])('refuses %j as a ticket', (ticket) => {
    expect(access().pageKeyFor(ticket)).toBeUndefined();
  });

  it('refuses a ticket another server gave', () => {
    expect(access().pageKeyFor(new ServerAccess('another-token').ticket())).toBeUndefined();
  });

  it('keeps no more than fifty tickets waiting, the oldest dropped', () => {
    const server = access();
    const oldest = server.ticket();
    const second = server.ticket();
    for (let given = 0; given < 49; given += 1) server.ticket();

    expect(server.pageKeyFor(oldest)).toBeUndefined();
    expect(server.pageKeyFor(second)).toBeDefined();
  });

  it('gives tickets an address and a shell carry unchanged', () => {
    expect(access().ticket()).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});
