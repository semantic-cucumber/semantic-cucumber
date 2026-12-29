import { describe, expect, it } from 'vitest';
import { applicationMembersOf, namedApartFrom, foldersSetAside } from '../../../../src/workspace/registry/applications/application-members';
import { storedProjectPath } from '../../../../src/workspace/registry/identity/project-identity';

const project = (path: string, name: string, application: string | undefined, lastRun?: string) => ({
  path,
  name,
  ...(application !== undefined ? { application } : {}),
  ...(lastRun !== undefined ? { lastRun } : {}),
});

describe('the members of an application', () => {
  it('are the projects that declare it', () => {
    const projects = [project('/work/orders', 'orders', 'shop'), project('/work/billing', 'billing', 'bank'), project('/work/tool', 'tool', undefined)];

    expect(applicationMembersOf(projects, 'shop')).toEqual({ members: [projects[0]], copies: [] });
  });

  it('count a service once when two folders hold it, as the store keeps one project by name', () => {
    const projects = [project('/work/orders', 'orders', 'shop', '2026-11-10T10:00:00.000Z'), project('/work/mail', 'mail', 'shop'), project('/exports/orders', 'orders', 'shop', '2026-11-02T10:00:00.000Z')];

    expect(applicationMembersOf(projects, 'shop').members.map((member) => member.path)).toEqual(['/work/orders', '/work/mail']);
  });

  it('are known by their ids: two names of one id are one service', () => {
    const projects = [project('/work/orders', '@shop/orders', 'shop', '2026-11-10T10:00:00.000Z'), project('/exports/orders', 'shop-orders', 'shop')];

    expect(applicationMembersOf(projects, 'shop')).toEqual({ members: [projects[0]], copies: [{ name: '@shop/orders', read: '/work/orders', setAside: ['/exports/orders'] }] });
  });

  it('are named apart when two services chose one name, for the map to draw each its own', () => {
    const projects = [project('/work/api', 'API', 'shop'), project(storedProjectPath('k3v9x2mq4tza'), 'API', 'shop'), project('/work/mail', 'mail', 'shop')];

    expect(applicationMembersOf(projects, 'shop').members.map((member) => member.name)).toEqual(['API (API)', 'API (k3v9x2mq4tza)', 'mail']);
  });

  it('keep their names beside a project of another application that chose the same one, which is told apart from them', () => {
    const services = [project('/work/api', 'API', 'shop')];
    const beside = [project(storedProjectPath('k3v9x2mq4tza'), 'API', 'billing'), project('/exports/api', 'API', 'billing'), project('/work/mail', 'mail', 'billing')];

    expect(namedApartFrom(services, beside).map(({ name }) => name)).toEqual(['API (k3v9x2mq4tza)', 'API (API)', 'mail']);
    expect(namedApartFrom(services, [beside[1]!])).toEqual([beside[1]]);
  });

  it('read the folder whose run is the most recent', () => {
    const projects = [project('/exports/orders', 'orders', 'shop', '2026-11-02T10:00:00.000Z'), project('/work/orders', 'orders', 'shop', '2026-11-10T10:00:00.000Z')];

    expect(applicationMembersOf(projects, 'shop').members.map((member) => member.path)).toEqual(['/work/orders']);
  });

  it('read a folder that ran rather than one that never did', () => {
    const projects = [project('/fresh/orders', 'orders', 'shop'), project('/work/orders', 'orders', 'shop', '2026-11-10T10:00:00.000Z')];

    expect(applicationMembersOf(projects, 'shop').members.map((member) => member.path)).toEqual(['/work/orders']);
  });

  it('read the first folder listed, the most recently used, when their runs bear one date', () => {
    const at = '2026-11-10T10:00:00.000Z';
    const projects = [project('/work/orders', 'orders', 'shop', at), project('/exports/orders', 'orders', 'shop', at)];

    expect(applicationMembersOf(projects, 'shop').members.map((member) => member.path)).toEqual(['/work/orders']);
  });

  it('name the folder read and the folders left aside, for the page to say them', () => {
    const projects = [
      project('/exports/orders', 'orders', 'shop', '2026-11-02T10:00:00.000Z'),
      project('/work/orders', 'orders', 'shop', '2026-11-10T10:00:00.000Z'),
      project('/old/orders', 'orders', 'shop'),
      project('/work/mail', 'mail', 'shop'),
    ];

    expect(applicationMembersOf(projects, 'shop').copies).toEqual([{ name: 'orders', read: '/work/orders', setAside: ['/exports/orders', '/old/orders'] }]);
  });

  it('give a service the folders left aside for the one it is read from, and nothing to a service one folder holds', () => {
    const copies = [{ name: 'orders', read: '/work/orders', setAside: ['/exports/orders'] }];

    expect(foldersSetAside(copies, '/work/orders')).toEqual({ setAside: ['/exports/orders'] });
    expect(foldersSetAside(copies, '/work/mail')).toEqual({});
  });

  it('leave apart a namesake of another application', () => {
    const projects = [project('/work/orders', 'orders', 'shop'), project('/bank/orders', 'orders', 'bank')];

    expect(applicationMembersOf(projects, 'shop')).toEqual({ members: [projects[0]], copies: [] });
  });
});
