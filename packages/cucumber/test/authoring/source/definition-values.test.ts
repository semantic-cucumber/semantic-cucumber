import { describe, expect, it } from 'vitest';
import { addedValue, definitionValuesAt, isNeutralName, renamedValue, valueAsText, valuesWithin } from '../../../src/authoring/source/definition-values';

const SOURCE = [
  "import { Then } from '@semantic-cucumber/cucumber';",
  '',
  'Then.Fact(',
  "  'the toast stays for {value:string} seconds, then {value2:int} more \\\\{not:a value}',",
  ').holdsIn(',
  '  Layout.toast,',
  '  async (toast, { value, value2 }) => {',
  "    expect(toast.label).toBe('value');",
  '    expect(await toast.for(value)).toBe(value2 + value.length);',
  '  },',
  ');',
  '',
  "Then('another {value:int}', ({ value }) => value);",
  '',
].join('\n');

describe('the values of the phrase a definition is written with', () => {
  it('reads each value of the phrase where it is written, an escaped brace left as text', () => {
    const definition = definitionValuesAt(SOURCE, 2)!;

    expect(definition.values.map(({ name, type }) => [name, type])).toEqual([
      ['value', 'string'],
      ['value2', 'int'],
    ]);
    expect(SOURCE.slice(definition.values[0]!.start, definition.values[0]!.end)).toBe('{value:string}');
    expect(definitionValuesAt(SOURCE, 1)).toBeUndefined();
  });

  it('renames a value in the phrase and wherever its definition reads it, and nowhere else', () => {
    const definition = definitionValuesAt(SOURCE, 2)!;
    const renamed = renamedValue(SOURCE, definition, definition.values[0]!, { name: 'duration', type: 'duration' });

    expect(renamed).toContain("'the toast stays for {duration} seconds, then {value2:int} more \\\\{not:a value}',");
    expect(renamed).toContain('async (toast, { duration, value2 }) => {');
    expect(renamed).toContain("expect(toast.label).toBe('value');");
    expect(renamed).toContain('expect(await toast.for(duration)).toBe(value2 + duration.length);');
    expect(renamed).toContain("Then('another {value:int}', ({ value }) => value);");
  });

  it('renames a value wherever its definition reads it, whatever the comments between hold', () => {
    const source = "Given.Fact('a city {value:string}')\n  // the address (don't trim it\n  .applyIn(db, (db, { value }) => {\n    /* it's kept: value */\n    return db.insert({ city: value }); // don't lower value\n  });\n";
    const definition = definitionValuesAt(source, 0)!;

    expect(renamedValue(source, definition, definition.values[0]!, { name: 'city', type: 'string' })).toBe(
      "Given.Fact('a city {city:string}')\n  // the address (don't trim it\n  .applyIn(db, (db, { city }) => {\n    /* it's kept: value */\n    return db.insert({ city: city }); // don't lower value\n  });\n",
    );
  });

  it('retypes a value without touching the code that reads it', () => {
    const definition = definitionValuesAt(SOURCE, 2)!;
    const retyped = renamedValue(SOURCE, definition, definition.values[1]!, { name: 'value2', type: 'float' });

    expect(retyped).toBe(SOURCE.replace('{value2:int}', '{value2:float}'));
  });

  it('tells a name the assistant gave without knowing what the value means', () => {
    expect(['value', 'value2', 'value12'].every(isNeutralName)).toBe(true);
    expect(['values', 'orderValue', 'duration'].some(isNeutralName)).toBe(false);
  });

  it('makes a value of a piece of the phrase, the values it holds merged into it, in each callback that reads values', () => {
    const source = [
      "Given.Fact('an address kept for {value:int} days').applyIn(db, (db, { actor, value }) => db.insert({ days: value })).applyIn(mail, (mail, { value }) => mail.send());",
      '',
    ].join('\n');
    const definition = definitionValuesAt(source, 0)!;
    const start = source.indexOf('{value:int}');
    const selection = { start, end: start + '{value:int} days'.length };

    expect(valuesWithin(definition, selection)?.map((value) => value.name)).toEqual(['value']);
    expect(valuesWithin(definition, { start: start + 2, end: selection.end })).toBeUndefined();
    expect(addedValue(source, definition, selection, { name: 'keptFor', type: 'duration' })).toBe(
      "Given.Fact('an address kept for {keptFor:duration}').applyIn(db, (db, { actor, keptFor }) => db.insert({ days: value })).applyIn(mail, (mail, { keptFor }) => mail.send());\n",
    );
  });

  it('gives a value back to the text of the phrase, escaped, and the callbacks stop reading it', () => {
    const source = "Given.Fact('an address in {value:string} for {who:actor}').applyIn(db, (db, { value }) => db.insert({})).applyIn(mail, ({ who, value }) => mail.send());\n";
    const definition = definitionValuesAt(source, 0)!;

    expect(valueAsText(source, definition, definition.values[0]!, '"Lyon (69)"')).toBe(
      "Given.Fact('an address in \"Lyon \\\\(69\\\\)\" for {who:actor}').applyIn(db, (db) => db.insert({})).applyIn(mail, ({ who }) => mail.send());\n",
    );
  });
});
