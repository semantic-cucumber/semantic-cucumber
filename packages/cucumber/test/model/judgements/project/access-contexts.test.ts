import { describe, expect, it } from 'vitest';
import { contextsOf } from '../../../../src/model/judgements/project/access-contexts';

describe('the access contexts of a scenario', () => {
  it('gives a role set on purpose to the actor it was set for, never to another actor of the scenario', () => {
    expect(contextsOf({ actors: ['member', 'visitor'], rolesByActor: { member: ['admin'] } })).toEqual([
      { actor: 'member', roles: ['admin'] },
      { actor: 'visitor', roles: [] },
    ]);
  });
});
