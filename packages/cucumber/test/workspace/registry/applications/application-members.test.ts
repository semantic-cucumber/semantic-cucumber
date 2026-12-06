import { describe, expect, it } from 'vitest';
import { applicationMembersOf, foldersSetAside } from '../../../../src/workspace/registry/applications/application-members';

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
