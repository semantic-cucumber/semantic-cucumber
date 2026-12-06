import { describe, expect, it } from 'vitest';
import { dependencyRole, unionOfRoles } from '../../../src/model/dependencies/dependency-role';

const use = { failing: false, answered: false, emits: false };

describe('the role of a dependency', () => {
  it('is read for a query, whatever the scenario does with it', () => {
    expect(dependencyRole({ ...use, kind: 'query' })).toBe('read');
    expect(dependencyRole({ ...use, kind: 'query', failing: true })).toBe('read');
  });

  it('is written for a command whose answer plays no part', () => {
    expect(dependencyRole({ ...use, kind: 'command' })).toBe('written');
  });

  it('is read and written for a command put down, or answering something the application reads', () => {
    expect(dependencyRole({ ...use, kind: 'command', failing: true })).toBe('read-written');
    expect(dependencyRole({ ...use, kind: 'command', answered: true })).toBe('read-written');
  });

  it('is written for a mail, an event or a push the application sends', () => {
    expect(dependencyRole({ ...use, emits: true })).toBe('written');
  });

  it('is never guessed for an operation no declaration qualifies', () => {
    expect(dependencyRole(use)).toBeUndefined();
  });
});

describe('the role of a system over its operations', () => {
  it('is both when one is read and another written', () => {
    expect(unionOfRoles(['read', 'written'])).toBe('read-written');
    expect(unionOfRoles(['read', undefined, 'read'])).toBe('read');
    expect(unionOfRoles(['written'])).toBe('written');
  });

  it('is none when no operation is qualified', () => {
    expect(unionOfRoles([undefined])).toBeUndefined();
  });
});
