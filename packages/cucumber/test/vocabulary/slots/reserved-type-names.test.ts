import { ParameterTypeRegistry } from '@cucumber/cucumber-expressions';
import { describe, expect, it } from 'vitest';
import { BUILT_IN_SLOT_TYPE_NAMES } from '../../../src/vocabulary/slots/built-in-slot-types';
import { RESERVED_TYPE_NAMES } from '../../../src/vocabulary/slots/slot-types';

describe('the names an actor type may not take', () => {
  it("are every type Cucumber's registry defines and every type the library gives, instant and duration included", () => {
    const cucumber = [...new ParameterTypeRegistry().parameterTypes].map((type) => type.name).filter((name): name is string => name !== undefined && name !== '');

    for (const name of [...cucumber, ...BUILT_IN_SLOT_TYPE_NAMES, 'long', 'instant', 'duration']) expect(RESERVED_TYPE_NAMES.has(name), name).toBe(true);
  });
});
