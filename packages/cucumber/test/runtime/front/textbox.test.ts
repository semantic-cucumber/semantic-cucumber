// @vitest-environment happy-dom
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { UI, Kind, locatorOf } from '../../../src/runtime/front/pages';

const field = () => document.querySelector('#field') as Element;

function readFrom(html: string, textbox = UI.components.textbox(UI.by.css('#field'))) {
  document.body.innerHTML = html;
  return textbox.data(field());
}

describe('a textbox', () => {
  it('is found by its label, and a gesture reaches it there', () => {
    const email = UI.components.textbox('E-mail');

    expect(email.kind).toBe(Kind.TEXTBOX);
    expect(locatorOf(email)).toEqual({ kind: 'label', value: 'E-mail' });
  });

  it('reads what is typed in it, valid and enabled when nothing says otherwise', () => {
    const reading = readFrom('<input id="field" value="ada@example.com">');

    expect(reading).toEqual({ value: 'ada@example.com', invalid: false, error: null, enabled: true });
  });

  it('reads the value of a text area', () => {
    document.body.innerHTML = '<textarea id="field"></textarea>';
    (field() as HTMLTextAreaElement).value = 'Lovely mug';

    expect(UI.components.textbox(UI.by.css('#field')).data(field()).value).toBe('Lovely mug');
  });

  it('is invalid when it carries aria-invalid="true"', () => {
    expect(readFrom('<input id="field" aria-invalid="true">').invalid).toBe(true);
  });

  it.each(['spelling', 'grammar', 'TRUE', 'True'])('is invalid when it carries aria-invalid="%s"', (value) => {
    expect(readFrom(`<input id="field" aria-invalid="${value}">`).invalid).toBe(true);
  });

  it.each(['false', 'FALSE', '', '   '])('is valid when its aria-invalid says no error: "%s"', (value) => {
    expect(readFrom(`<input id="field" aria-invalid="${value}">`).invalid).toBe(false);
  });

  it('is invalid when aria-invalid="true" is padded with spaces', () => {
    expect(readFrom('<input id="field" aria-invalid="  true  ">').invalid).toBe(true);
  });

  it('reads no error from the hint it describes while its aria-invalid is empty', () => {
    const reading = readFrom('<input id="field" aria-invalid="" aria-describedby="hint"><p id="hint">Six letters</p>');

    expect(reading.error).toBeNull();
  });

  it('reads the message it describes as its error when aria-invalid names a kind of error', () => {
    const reading = readFrom('<input id="field" aria-invalid="spelling" aria-describedby="hint"><p id="hint">Check the spelling</p>');

    expect(reading.error).toBe('Check the spelling');
  });

  it('is invalid when the browser holds it invalid once the user has acted on it', () => {
    const userInvalid = { value: 'ada', matches: (selector: string) => selector === ':user-invalid', getAttribute: () => null } as unknown as Element;

    expect(UI.components.textbox(UI.by.css('#field')).data(userInvalid).invalid).toBe(true);
  });

  it('is not held invalid by a browser that does not know :user-invalid', () => {
    const unsupported = {
      value: '',
      matches: (selector: string) => {
        if (selector === ':user-invalid') throw new SyntaxError(`'${selector}' is not a valid selector`);
        return false;
      },
      getAttribute: () => null,
    } as unknown as Element;

    expect(UI.components.textbox(UI.by.css('#field')).data(unsupported).invalid).toBe(false);
  });

  it('is disabled by the one rule of disablement', () => {
    expect(readFrom('<input id="field" disabled>').enabled).toBe(false);
    expect(readFrom('<input id="field" aria-disabled="true">').enabled).toBe(false);
  });
});

describe('a password field', () => {
  function passwordField(typed: string, attributes = ''): Element {
    document.body.innerHTML = `<input id="field" type="password" ${attributes}><p id="password-error">Too short</p>`;
    (field() as HTMLInputElement).value = typed;
    return field();
  }

  it('reads what is typed in it as dots, as many whatever the length of the password', () => {
    const textbox = UI.components.textbox(UI.by.css('#field'));

    expect(textbox.data(passwordField('pw')).value).toBe('••••••••');
    expect(textbox.data(passwordField('correct horse battery staple')).value).toBe('••••••••');
  });

  it('reads as dots whatever the case its type is written in', () => {
    document.body.innerHTML = '<input id="field" type="PASSWORD">';
    (field() as HTMLInputElement).value = 'correct horse';

    expect(UI.components.textbox(UI.by.css('#field')).data(field()).value).toBe('••••••••');
  });

  it('reads empty while nothing is typed in it, so that an empty field is still told apart', () => {
    expect(UI.components.textbox(UI.by.css('#field')).data(passwordField('')).value).toBe('');
  });

  it('reads its state and its error as any field does', () => {
    const reading = UI.components.textbox(UI.by.css('#field')).data(passwordField('pw', 'aria-invalid="true" aria-errormessage="password-error" disabled'));

    expect(reading).toEqual({ value: '••••••••', invalid: true, error: 'Too short', enabled: false });
  });

  it('reads in clear once the page shows the password, as the user then sees it', () => {
    const shown = passwordField('correct horse');
    (shown as HTMLInputElement).type = 'text';

    expect(UI.components.textbox(UI.by.css('#field')).data(shown).value).toBe('correct horse');
  });
});

describe('the error of a textbox', () => {
  it('is the message its aria-errormessage designates', () => {
    const reading = readFrom('<input id="field" aria-invalid="true" aria-errormessage="email-error"><p id="email-error"> Enter a valid e-mail </p>');

    expect(reading.error).toBe('Enter a valid e-mail');
  });

  it('is the text aria-describedby designates while the field is invalid', () => {
    const html = (invalid: boolean) => `<input id="field" aria-invalid="${invalid}" aria-describedby="email-error"><p id="email-error">Enter a valid e-mail</p>`;

    expect(readFrom(html(true)).error).toBe('Enter a valid e-mail');
    expect(readFrom(html(false)).error).toBeNull();
  });

  it('prefers aria-errormessage to aria-describedby, which may designate a hint', () => {
    const reading = readFrom(
      '<input id="field" aria-invalid="true" aria-describedby="hint" aria-errormessage="email-error"><p id="hint">Your work address</p><p id="email-error">Enter a valid e-mail</p>',
    );

    expect(reading.error).toBe('Enter a valid e-mail');
  });

  it('is not read from aria-errormessage while the field is valid, as ARIA reads it', () => {
    expect(readFrom('<input id="field" aria-errormessage="email-error"><p id="email-error">Enter a valid e-mail</p>').error).toBeNull();
  });

  it('is found inside the shadow root the field stands in', () => {
    document.body.innerHTML = '<div id="host"></div><p id="email-error">Not this one</p>';
    const shadow = document.querySelector('#host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<input id="field" aria-invalid="true" aria-errormessage="email-error"><p id="email-error">Enter a valid e-mail</p>';

    expect(UI.components.textbox(UI.by.css('#field')).data(shadow.querySelector('#field')!).error).toBe('Enter a valid e-mail');
  });

  it('names the link that points to nothing in the page, when no message is read', () => {
    const reading = readFrom('<input id="field" aria-invalid="true" aria-errormessage="nope">');

    expect(reading).toEqual({ value: '', invalid: true, error: null, enabled: true, danglingLink: { attribute: 'aria-errormessage', ids: 'nope' } });
    expect(readFrom('<input id="field" aria-invalid="true" aria-describedby="hint gone">').danglingLink).toEqual({ attribute: 'aria-describedby', ids: 'hint gone' });
  });

  it('names no dangling link once a message is read', () => {
    const reading = readFrom('<input id="field" aria-invalid="true" aria-errormessage="nope" aria-describedby="email-error"><p id="email-error">Enter a valid e-mail</p>');

    expect(reading.error).toBe('Enter a valid e-mail');
    expect(reading).not.toHaveProperty('danglingLink');
  });

  it('is read by the locator the textbox declares when nothing in the page links it', () => {
    const html = '<input id="field" aria-invalid="true"><p data-testid="email-error">Enter a valid e-mail</p>';

    expect(readFrom(html).error).toBeNull();
    expect(readFrom(html, UI.components.textbox(UI.by.css('#field'), { error: UI.by.testId('email-error') })).error).toBe('Enter a valid e-mail');
  });

  it('is empty when the declared message is not in the page, which no link would tell apart from an absent one', () => {
    expect(readFrom('<input id="field">', UI.components.textbox(UI.by.css('#field'), { error: UI.by.css('.email-error') })).error).toBe('');
  });

  it('is designated by CSS or a test id, the only locators the page resolves', () => {
    expect(() => UI.components.textbox('E-mail', { error: UI.by.role('alert') })).toThrow(
      "UI.components.textbox: its error is designated by UI.by.css(…) or UI.by.testId(…), which the page resolves when it reads the field.",
    );
  });
});

describe('a field whose message the page shows without linking it', () => {
  // The technical bench's page, read from its source: the package compiles nothing outside its own folder.
  const source = fs.readFileSync(path.join(__dirname, '../../../../../examples/technical-bench/service/postcode-page.ts'), 'utf8');
  const POSTCODE_PAGE = source.slice(source.indexOf('`') + 1, source.lastIndexOf('`'));

  // Its script played on its markup: it marks the field invalid and shows its message apart.
  function refusedPostcode(): Element {
    const markup = POSTCODE_PAGE.slice(POSTCODE_PAGE.indexOf('<main>'), POSTCODE_PAGE.indexOf('</main>') + '</main>'.length);
    const script = POSTCODE_PAGE.slice(POSTCODE_PAGE.indexOf('<script>') + '<script>'.length, POSTCODE_PAGE.indexOf('</script>'));
    document.body.innerHTML = markup;
    new Function(script)();
    const postcode = document.querySelector('#postcode') as HTMLInputElement;
    postcode.value = 'ABC';
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    return postcode;
  }

  it('reads no message while the page links none to the field', () => {
    const reading = UI.components.textbox(UI.by.css('#postcode')).data(refusedPostcode());

    expect(reading).toMatchObject({ invalid: true, error: null });
  });

  it('reads the message once the textbox declares where it is', () => {
    const reading = UI.components.textbox(UI.by.css('#postcode'), { error: UI.by.testId('postcode-error') }).data(refusedPostcode());

    expect(reading).toMatchObject({ invalid: true, error: 'Enter a five-digit postcode' });
  });
});
