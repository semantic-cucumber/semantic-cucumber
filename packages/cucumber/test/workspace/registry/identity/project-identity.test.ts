import { describe, expect, it } from 'vitest';
import { projectIdOf, storedProjectPath } from '../../../../src/workspace/registry/identity/project-identity';

// Each expected id follows storeIdOf's rule: a leading @ dropped, each run of characters outside [A-Za-z0-9._-] made one
// dash, dashes trimmed at both ends, and 'project' for what is left empty.
describe('the id of a project', () => {
  const idOfNamed = (name: string) => projectIdOf({ path: '/work/shop', name });

  it('is its name made safe for a URL, its case kept', () => {
    expect(['orders', '@demo-shop/orders', 'My Shop', 'Orders', 'team/orders', 'a..b_c'].map(idOfNamed)).toEqual(['orders', 'demo-shop-orders', 'My-Shop', 'Orders', 'team-orders', 'a..b_c']);
  });

  it('makes one dash of a run of characters a URL does not keep, and trims what borders it', () => {
    expect(['Café crème', '@@scope/x', ' orders '].map(idOfNamed)).toEqual(['Caf-cr-me', 'scope-x', 'orders']);
  });

  it("is 'project' for a name with nothing a URL keeps", () => {
    expect(['', '@', '---'].map(idOfNamed)).toEqual(['project', 'project', 'project']);
  });

  it("is 'project' for a name made of dots, which would name a folder above the project's own", () => {
    expect(['.', '..', '@..', '...'].map(idOfNamed)).toEqual(['project', 'project', 'project', 'project']);
  });

  it('is the one the store keeps it under when this machine has no clone of it, whatever it is called', () => {
    expect(projectIdOf({ path: storedProjectPath('k3v9x2mq4tza'), name: 'Orders' })).toBe('k3v9x2mq4tza');
  });
});
