import { describe, expect, it } from 'vitest';
import { passedInReplay, signedInBefore } from '../../../../../src/model/judgements/project/run/sign-in-frames';

describe('a frame of the replay', () => {
  it('is passed when taken while an actor signed in, the screen the sign-in failed on and the act shown', () => {
    expect([passedInReplay({ signingIn: 'Ada' }), passedInReplay({ signingIn: 'Ada', failed: true }), passedInReplay({}), passedInReplay({ failed: true })]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('names the actor who signed in right before it, on the first frame shown after a sign-in only', () => {
    const frames = [{ signingIn: 'Ada' }, {}, {}, { signingIn: 'Bob' }, { signingIn: 'Bob', failed: true }, {}];

    expect(frames.map((_, index) => signedInBefore(frames, index))).toEqual([undefined, 'Ada', undefined, undefined, 'Bob', undefined]);
  });
});
