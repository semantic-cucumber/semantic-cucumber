import { describe, expect, it } from 'vitest';

import { definitionStatementAt, topLevelDefinitions } from '../../../src/authoring/source/definition-statements';

const STEPS = `import { Then } from '@semantic-cucumber/cucumber';

Then(/^the order "([^"]*)" is (\\w+)$/, async (orderId: string, status: string) => {
  check(orderId, status);
});

Then('the basket is empty', () => {
  empty();
});
`;

describe('the definitions written in a steps file', () => {
  it('each end where its statement ends, though one of them reads a regular expression that holds quotes', () => {
    const ends = topLevelDefinitions(STEPS).map((definition) => STEPS.slice(definition.end - 3, definition.end));

    expect(ends).toEqual(['});', '});']);
  });

  it('are found when their call is typed', () => {
    const source = `Given<MyWorld>('a basket', function () {\n  filled();\n});\n`;

    expect(topLevelDefinitions(source).map(({ keyword }) => keyword)).toEqual(['Given']);
    expect(definitionStatementAt(source, 0)?.body).toBe('function () {\n  filled();\n}');
  });

  it('keep their body as written when their regular expression holds a quote left unpaired', () => {
    const source = `Then(/^the customer says "hello$/, async () => {\n  greeted();\n});\n`;

    expect(definitionStatementAt(source, 0)?.body).toBe('async () => {\n  greeted();\n}');
  });
});
