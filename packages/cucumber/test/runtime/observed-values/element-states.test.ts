import { describe, expect, it } from 'vitest';
import { Kind } from '../../../src/runtime/front/elements/kinds';
import { elementVocabulary } from '../../../src/runtime/observed-values/element-states';
import { observed } from '../../../src/runtime/observed-values/observed';
import { readingOf } from '../../../src/runtime/observed-values/provenance';
import { verifyingAttempt, type Check } from '../../../src/runtime/observed-values/verification';

type Checks = Record<string, (...expected: unknown[]) => void>;

/** One element as a `.shown` hands it over: observed under the name its page declares, with the checks of its kind. */
async function checking(kind: Kind, declared: string, read: object, verify: (should: Checks) => void): Promise<readonly Check[]> {
  const reading = readingOf(`"${declared}"`);
  const { checks } = await verifyingAttempt(reading, () => verify((observed(read, reading, elementVocabulary(kind)) as { should: Checks }).should));
  return checks;
}

const button = (enabled: boolean) => ({ text: 'Check out now', enabled });
const onButton = (enabled: boolean, verify: (should: Checks) => void) => checking(Kind.BUTTON, 'Check out', button(enabled), verify);

describe('should.beEnabled and should.beDisabled on a button', () => {
  it('pass on the state the button is in, and keep the button for the replay to show it', async () => {
    const disabled = button(false);

    const checks = await checking(Kind.BUTTON, 'Check out', disabled, (should) => should['beDisabled']!());

    expect(checks.map(({ kind, evidence }) => ({ kind, evidence }))).toEqual([{ kind: 'beDisabled', evidence: [disabled] }]);
    await expect(onButton(true, (should) => should['beEnabled']!())).resolves.toHaveLength(1);
  });

  it('fail by naming the check, the button as its page declares it, then the state it is in', async () => {
    await expect(onButton(true, (should) => should['beDisabled']!())).rejects.toThrow('should.beDisabled failed on "Check out". It is enabled.');
    await expect(onButton(false, (should) => should['beEnabled']!())).rejects.toThrow('should.beEnabled failed on "Check out". It is disabled.');
  });

  it('say what the element reads when a reading that replaced the default one left the state out', async () => {
    await expect(checking(Kind.BUTTON, 'Check out', { label: 'Check out' }, (should) => should['beDisabled']!())).rejects.toThrow(
      'should.beDisabled failed on "Check out". It reads { label }, without "enabled". A reading given with data or fields replaces the one this check reads.',
    );
  });
});

describe('a check of a state the reading of the element left out', () => {
  const REPLACED = 'A reading given with data or fields replaces the one this check reads.';

  it('says what the element reads, and which state is missing', async () => {
    await expect(checking(Kind.TEXTBOX, 'E-mail', { value: 'ada@' }, (should) => should['beInvalid']!())).rejects.toThrow(
      `should.beInvalid failed on "E-mail". It reads { value }, without "invalid" and "error". ${REPLACED}`,
    );
    await expect(checking(Kind.TEXTBOX, 'E-mail', { invalid: true }, (should) => should['beInvalid']!('Too short'))).rejects.toThrow('It reads { invalid }, without "invalid" and "error".');
    await expect(checking(Kind.CHECKBOX, 'Gift wrapping', { label: 'Gift wrapping' }, (should) => should['beChecked']!())).rejects.toThrow(
      `should.beChecked failed on "Gift wrapping". It reads { label }, without "checked". ${REPLACED}`,
    );
    await expect(checking(Kind.RADIOGROUP, 'Your rating', { chosen: null }, (should) => should['haveChosen']!('4'))).rejects.toThrow(
      `should.haveChosen failed on "Your rating". It reads { chosen }, without "chosen" and "options". ${REPLACED}`,
    );
  });
});

describe('the checks an element carries', () => {
  const offered = async (kind: Kind): Promise<string[]> => {
    let names: string[] = [];
    await checking(kind, 'Any', {}, (should) => void (names = Object.keys(should).sort()));
    return names;
  };

  it('are those of its kind, with what any observed object carries', async () => {
    expect(await offered(Kind.LINK)).toEqual(['beDisabled', 'beEnabled', 'equal', 'match', 'satisfy']);
    expect(await offered(Kind.BUTTON)).toEqual(['beDisabled', 'beEnabled', 'equal', 'match', 'satisfy']);
    expect(await offered(Kind.TEXTBOX)).toEqual(['beDisabled', 'beEnabled', 'beInvalid', 'equal', 'match', 'satisfy']);
    expect(await offered(Kind.CHECKBOX)).toEqual(['beChecked', 'beDisabled', 'beEnabled', 'beUnchecked', 'equal', 'match', 'satisfy']);
    expect(await offered(Kind.RADIOGROUP)).toEqual(['beDisabled', 'beEnabled', 'equal', 'haveChosen', 'match', 'satisfy']);
  });

  it('are those of a list or of an object on a part of what it reads, the states being those of the element alone', async () => {
    const group = { chosen: '4', enabled: true, options: [{ value: '3', enabled: true }, { value: '4', enabled: true }] };
    type Part = { should: Checks };
    let ofTheList: string[] = [];
    let ofAnOption: string[] = [];
    const reading = readingOf('"Your rating"');

    await verifyingAttempt(reading, () => {
      const read = observed(group, reading, elementVocabulary(Kind.RADIOGROUP)) as unknown as { options: Part[] & Part };
      read.options.should['haveCount']!(2);
      ofTheList = Object.keys(read.options.should);
      ofAnOption = Object.keys(read.options[0]!.should);
    });

    expect(ofTheList).toContain('contain');
    expect(ofAnOption.sort()).toEqual(['equal', 'match', 'satisfy']);
  });

  it('still compare what the element reads', async () => {
    await expect(onButton(true, (should) => should['match']!({ text: 'Check out now' }))).resolves.toHaveLength(1);
    await expect(onButton(true, (should) => should['match']!({ text: 'Pay' }))).rejects.toThrow('should.match failed on "Check out".');
  });
});

const textbox = (invalid: boolean, error: string | null, value = 'ada@') => ({ value, invalid, error, enabled: true });
const onField = (read: object, verify: (should: Checks) => void) => checking(Kind.TEXTBOX, 'E-mail', read, verify);
const FAILED = 'should.beInvalid failed on "E-mail".';

describe('should.beInvalid on a field', () => {
  it('passes on an invalid field, whatever its error reads when no message is expected', async () => {
    await expect(onField(textbox(true, 'Too short'), (should) => should['beInvalid']!())).resolves.toHaveLength(1);
  });

  it('passes on an invalid field whose error reads the message expected, whole', async () => {
    await expect(onField(textbox(true, 'Enter a valid e-mail'), (should) => should['beInvalid']!('Enter a valid e-mail'))).resolves.toHaveLength(1);
    await expect(onField(textbox(true, 'Enter a valid e-mail'), (should) => should['beInvalid']!('Enter a valid'))).rejects.toThrow(
      `${FAILED} Expected its error to read "Enter a valid", but it reads "Enter a valid e-mail".`,
    );
  });

  it('checks the invalid state before the message', async () => {
    await expect(onField(textbox(false, 'Enter a valid e-mail'), (should) => should['beInvalid']!('Enter a valid e-mail'))).rejects.toThrow(`${FAILED} It is valid.`);
  });

  it('says how to link the message when no message is linked to the field', async () => {
    await expect(onField(textbox(true, null), (should) => should['beInvalid']!('Enter a valid e-mail'))).rejects.toThrow(
      `${FAILED} Expected its error to read "Enter a valid e-mail", but no message is linked to the field. ` +
        'Link it in the page with aria-errormessage="<id of the message>", or with aria-describedby on a field marked aria-invalid="true". ' +
        "You can also declare where it is shown, with UI.components.textbox('…', { error: UI.by.testId('…') }).",
    );
  });

  it('says which link points to nothing in the page, rather than to add a link already there', async () => {
    const dangling = { ...textbox(true, null), danglingLink: { attribute: 'aria-errormessage', ids: 'nope' } };

    await expect(onField(dangling, (should) => should['beInvalid']!('Enter a valid e-mail'))).rejects.toThrow(
      `${FAILED} Expected its error to read "Enter a valid e-mail", but aria-errormessage points to "nope", which is not in the page.`,
    );
  });

  it('says when the message declared is empty or not in the page', async () => {
    await expect(onField(textbox(true, ''), (should) => should['beInvalid']!('Enter a valid e-mail'))).rejects.toThrow(
      `${FAILED} Expected its error to read "Enter a valid e-mail", but the message linked to it is empty or not in the page.`,
    );
  });

  it('never names the field by what it holds, which may be a password', async () => {
    const failure = await onField(textbox(false, null, 'correct horse'), (should) => should['beInvalid']!()).catch((error: Error) => error.message);

    expect(failure).toBe(`${FAILED} It is valid.`);
  });
});

const box = (checked: boolean | 'mixed') => ({ label: 'Gift wrapping €4.00 per parcel', checked, enabled: true });
const onBox = (checked: boolean | 'mixed', verify: (should: Checks) => void) => checking(Kind.CHECKBOX, 'Gift wrapping', box(checked), verify);

describe('should.beChecked and should.beUnchecked on a box', () => {
  it('pass on the state the box is in', async () => {
    await expect(onBox(true, (should) => should['beChecked']!())).resolves.toHaveLength(1);
    await expect(onBox(false, (should) => should['beUnchecked']!())).resolves.toHaveLength(1);
  });

  it('fail by naming the box as its page declares it, not by the whole label it reads', async () => {
    await expect(onBox(false, (should) => should['beChecked']!())).rejects.toThrow('should.beChecked failed on "Gift wrapping". It is unchecked.');
    await expect(onBox(true, (should) => should['beUnchecked']!())).rejects.toThrow('should.beUnchecked failed on "Gift wrapping". It is checked.');
  });

  // Held as unchecked, a box half ticked would pass a check that nothing is ticked.
  it('hold a mixed box as neither checked nor unchecked, and say so', async () => {
    const MIXED = 'It is mixed, neither checked nor unchecked (aria-checked="mixed" or indeterminate).';

    await expect(onBox('mixed', (should) => should['beChecked']!())).rejects.toThrow(`should.beChecked failed on "Gift wrapping". ${MIXED}`);
    await expect(onBox('mixed', (should) => should['beUnchecked']!())).rejects.toThrow(`should.beUnchecked failed on "Gift wrapping". ${MIXED}`);
  });
});

const OPTIONS = [
  { value: '1', label: '1 star' },
  { value: '4', label: '4 stars' },
  { value: '5', label: '5 stars' },
];
const group = (chosen: string | null) => ({ label: 'Your rating (required)', chosen: OPTIONS.find((option) => option.value === chosen) ?? null, options: OPTIONS, enabled: true });
const onGroup = (chosen: string | null, verify: (should: Checks) => void) => checking(Kind.RADIOGROUP, 'Your rating', group(chosen), verify);
const NOT_CHOSEN = 'should.haveChosen failed on "Your rating".';

describe('should.haveChosen on a group of radios', () => {
  it('passes on the radio of that value, or else of that name', async () => {
    await expect(onGroup('4', (should) => should['haveChosen']!('4'))).resolves.toHaveLength(1);
    await expect(onGroup('4', (should) => should['haveChosen']!('4 stars'))).resolves.toHaveLength(1);
  });

  it('names the radio expected and the one chosen when it is another, or that none is', async () => {
    await expect(onGroup('5', (should) => should['haveChosen']!('4'))).rejects.toThrow(`${NOT_CHOSEN} Expected "4" (4 stars), but "5" (5 stars) is chosen.`);
    await expect(onGroup(null, (should) => should['haveChosen']!('4'))).rejects.toThrow(`${NOT_CHOSEN} Expected "4" (4 stars), but none is chosen.`);
  });

  it('lists the radios of the group when none has the value or the name expected', async () => {
    await expect(onGroup('4', (should) => should['haveChosen']!('3'))).rejects.toThrow(
      `${NOT_CHOSEN} None of its radios has the value or the name "3". It offers "1" (1 star), "4" (4 stars), "5" (5 stars).`,
    );
  });
});

describe('should.haveChosen on a dropdown', () => {
  const options = [
    { value: 'cheese', label: 'Cheese' },
    { value: 'ham', label: 'Ham' },
    { value: 'egg', label: 'Egg' },
  ];
  const several = { label: 'Toppings', chosen: [options[0], options[2]], options, enabled: true };
  const onToppings = (read: object, verify: (should: Checks) => void) => checking(Kind.DROPDOWN, 'Toppings', read, verify);

  it('passes on exactly the options selected, by value or label, in any order', async () => {
    await expect(onToppings(several, (should) => should['haveChosen']!(['Egg', 'cheese']))).resolves.toHaveLength(1);
  });

  it('fails when an option more or less is selected', async () => {
    await expect(onToppings(several, (should) => should['haveChosen']!(['cheese']))).rejects.toThrow(
      'Expected "cheese" (Cheese), but "cheese" (Cheese), "egg" (Egg) is chosen.',
    );
  });

  it('refuses a text where several may be chosen', async () => {
    await expect(onToppings(several, (should) => should['haveChosen']!('cheese'))).rejects.toThrow('give haveChosen a list');
  });

  it('says why the choice could not be read rather than passing on nothing', async () => {
    const unreadable = { label: 'Toppings', enabled: true, unreadableChoices: 'This element is a <div>.' };

    await expect(onToppings(unreadable, (should) => should['haveChosen']!([]))).rejects.toThrow('This element is a <div>.');
    expect(() => (observed(unreadable, readingOf('"Toppings"'), elementVocabulary(Kind.DROPDOWN)) as unknown as { options: unknown }).options).toThrow(
      'This element is a <div>.',
    );
  });
});
