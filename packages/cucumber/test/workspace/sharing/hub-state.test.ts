import { describe, expect, it } from 'vitest';
import { hubStateOf } from '../../../src/workspace/sharing/hub-state';

describe('the repository the services of an application declare', () => {
  it('is the one most of them name, the others said conflicting or missing', () => {
    expect(hubStateOf([{ name: 'api', hub: 'git@x:a.git' }, { name: 'web', hub: 'git@x:a.git' }, { name: 'jobs' }])).toEqual({ url: 'git@x:a.git', conflicting: false, missing: ['jobs'] });
  });

  it('is none, with the refused address and who declares it, when the only address declared is refused', () => {
    expect(hubStateOf([{ name: 'api', refusedAddress: 'git@x:a;id' }, { name: 'web' }])).toEqual({
      conflicting: false,
      missing: [],
      refused: { address: 'git@x:a;id', names: ['api'] },
    });
  });

  it('keeps the address a service declares rightly when another declares one that is refused', () => {
    expect(hubStateOf([{ name: 'api', hub: 'git@x:a.git' }, { name: 'web', refusedAddress: 'git@x:a;id' }])).toEqual({ url: 'git@x:a.git', conflicting: false, missing: ['web'] });
  });
});
