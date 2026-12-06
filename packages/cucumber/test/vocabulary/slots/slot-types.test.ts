import { ParameterType, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';
import { describe, expect, it } from 'vitest';
import { ActorTypeRegistry } from '../../../src/runtime/actors/actor-registry';
import { actorsOf } from '../../../src/runtime/actors/actor-parameter';
import { chainedSlotTypes, cucumberSlotTypes } from '../../../src/vocabulary/slots/slot-types';
import { librarySlotTypes } from '../../../src/runtime/actors/actor-slot-types';

describe('cucumberSlotTypes', () => {
  it('gives the value Cucumber would give for a built-in type', () => {
    const types = cucumberSlotTypes(new ParameterTypeRegistry());

    expect(types.get('int')?.resolve('42', {})).toBe(42);
    expect(types.get('string')?.resolve('"a \\"b\\""', {})).toBe('a "b"');
    expect(types.get('word')?.origin).toBe('built in');
  });

  it('applies the transformer of a suite type, and says where it comes from', () => {
    const registry = new ParameterTypeRegistry();
    registry.defineParameterType(new ParameterType('ago', ['\\d+ days ago'], null, (raw: string) => `-${raw}`, true, false));
    const ago = cucumberSlotTypes(registry).get('ago');

    expect(ago?.resolve('3 days ago', {})).toBe('-3 days ago');
    expect(ago?.origin).toBe('declared by defineParameterType');
  });

  it('does not know a name nobody declares', () => {
    expect(cucumberSlotTypes(new ParameterTypeRegistry()).get('warehouseId')).toBeUndefined();
  });
});

describe('chainedSlotTypes', () => {
  it('gives priority to library types, and lists each name once', () => {
    const actors = new ActorTypeRegistry();
    const catalog = chainedSlotTypes(
      librarySlotTypes({ types: actors, enter: (world) => actorsOf(world, actors) }),
      cucumberSlotTypes(new ParameterTypeRegistry()),
    );

    expect(catalog.get('text')?.resolve('any thing', {})).toBe('any thing');
    const names = catalog.known().map((type) => type.name);
    expect(names).toContain('int');
    expect(names.filter((name) => name === 'text')).toHaveLength(1);
  });
});
