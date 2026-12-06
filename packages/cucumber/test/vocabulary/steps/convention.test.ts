import { describe, expect, it } from 'vitest';
import { extractFacts, operationWrittenAs, writtenNameOf } from '../../../src/vocabulary/steps/convention';

const isActorType = (typeName: string | undefined) => typeName === 'actor' || typeName === 'customer' || typeName === 'merchandiser';

describe('extractFacts', () => {
  it('draws no fact from the state name: a branch is declared, not guessed', () => {
    expect(extractFacts([{ name: 'state', typeName: 'word' }], ['attached'], isActorType)).toEqual({});
  });

  it('reads the actor by its type, and the other facts by the slot name', () => {
    expect(
      extractFacts(
        [{ name: 'who', typeName: 'customer' }, { name: 'verb', typeName: 'verb' }, { name: 'action', typeName: 'word' }],
        ['customer', 'GET', '/v1/order'],
        isActorType,
      ),
    ).toEqual({ actor: 'customer', verb: 'GET', action: '/v1/order' });
  });

  it('ignores project-specific slots', () => {
    expect(extractFacts([{ name: 'merchandiser', typeName: 'merchandiser' }, { name: 'city', typeName: 'string' }], ['merchandiser', 'Bordeaux'], isActorType)).toEqual({
      actor: 'merchandiser',
    });
  });

  it('among several actors, keeps the one acting before .performs(', () => {
    const slots = [{ name: 'inviter', typeName: 'customer' }, { name: 'invitee', typeName: 'merchandiser' }];

    expect(extractFacts(slots, ['customer', 'merchandiser'], isActorType, 'invitee')).toEqual({ actor: 'merchandiser' });
  });

  it('never guesses the actor among several without reading .performs(', () => {
    const slots = [{ name: 'inviter', typeName: 'customer' }, { name: 'invitee', typeName: 'merchandiser' }];

    expect(extractFacts(slots, ['customer', 'merchandiser'], isActorType)).toEqual({});
  });

  it('reads the name and type of the actor the sentence introduces', () => {
    expect(
      extractFacts([{ name: 'actorName', typeName: 'actorName' }, { name: 'actorType', typeName: 'actorType' }], ['Alice', 'customer'], isActorType),
    ).toEqual({ actorName: 'Alice', actorType: 'customer' });
  });

  it('invents nothing when a value is missing', () => {

    expect(extractFacts([{ name: 'who', typeName: 'actor' }, { name: 'verb', typeName: 'verb' }], ['customer'], isActorType)).toEqual({
      actor: 'customer',
    });
  });
});

describe('the name an operation is written under', () => {
  it('is its own, except for the three a Given writes otherwise', () => {
    expect(writtenNameOf('ActorHasRoles')).toBe('ActorHasRoles');
    expect([writtenNameOf('ActorIs'), writtenNameOf('ActorProperty'), writtenNameOf('State')]).toEqual(['Actor', 'ActorHasProperty', 'Fact']);
  });

  it('reads Fact as the fact a Given sets and as the fact a Then checks', () => {
    expect(operationWrittenAs('Given', 'Fact')).toBe('State');
    expect(operationWrittenAs('Then', 'Fact')).toBe('Fact');
  });

  it('reads an operation written under a keyword that does not offer it, renamed or not', () => {
    expect(operationWrittenAs('When', 'ActorHasRoles')).toBe('ActorHasRoles');
    expect(operationWrittenAs('Then', 'Actor')).toBe('ActorIs');
    expect(operationWrittenAs('When', 'Fact')).toBe('Fact');
  });

  it('reads no operation in a name that is none', () => {
    expect(operationWrittenAs('Given', 'Anything')).toBeUndefined();
  });
});
