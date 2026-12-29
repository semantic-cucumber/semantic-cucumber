// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { UI, Kind, forgetDeclaredPages, locatorOf } from '../../../src/runtime/front/pages';
import type { SelectorOf } from '../../../src/runtime/front/elements/dom';
import { declaredContainers, forgetDeclaredSelectors } from '../../../src/runtime/front/elements/declared-containers';
import { gesturesToChoose } from '../../../src/runtime/front/element-gestures';
import { choiceAmong } from '../../../src/runtime/front/elements/choice/choice-option';
import { missingRadio, type RadioChoices } from '../../../src/runtime/front/elements/radio-group';

const group = () => document.querySelector('#group') as Element;

function readFrom(html: string, radioGroup = UI.components.radioGroup(UI.by.css('#group'))) {
  document.body.innerHTML = html;
  return radioGroup.data(group());
}

const STARS = `<fieldset id="group" role="radiogroup"><legend>Your rating</legend>
  <label><input type="radio" name="rating" value="1" aria-label="1 star"></label>
  <label><input type="radio" name="rating" value="2" aria-label="2 stars"></label>
  <label><input type="radio" name="rating" value="3" aria-label="3 stars"></label></fieldset>`;

describe('a radio group', () => {
  afterEach(() => forgetDeclaredSelectors());

  it('is found by its name as an element of role radiogroup, and a gesture reaches it there', () => {
    const rating = UI.components.radioGroup('Your rating');

    expect(rating.kind).toBe(Kind.RADIOGROUP);
    expect(locatorOf(rating)).toEqual({ kind: 'role', role: 'radiogroup', name: 'Your rating' });
  });

  it('is found by a locator too, a fieldset that holds radios among them', () => {
    expect(locatorOf(UI.components.radioGroup(UI.by.role('group', 'Delivery')))).toEqual({ kind: 'role', role: 'group', name: 'Delivery' });
  });

  it('keeps the name it was given, by which a failed check names the group, and none when given a locator', () => {
    expect(UI.components.radioGroup('Your rating').name).toBe('Your rating');
    expect(UI.components.radioGroup(UI.by.testId('rating')).name).toBeUndefined();
  });

  it('declares itself as the container of its radios when found by CSS or a test id', () => {
    UI.components.radioGroup(UI.by.testId('rating'));

    expect(declaredContainers()).toContain('[data-testid="rating"]');
  });

  it('reads its label, its radios by value and name, and none chosen as null', () => {
    expect(readFrom(STARS)).toEqual({
      label: 'Your rating',
      chosen: null,
      options: [
        { value: '1', label: '1 star' },
        { value: '2', label: '2 stars' },
        { value: '3', label: '3 stars' },
      ],
      enabled: true,
    });
  });

  it('reads the radio chosen now, not the one its markup first gave', () => {
    document.body.innerHTML = STARS.replace('value="1"', 'value="1" checked');
    (document.querySelector('input[value="2"]') as HTMLInputElement).checked = true;

    expect(UI.components.radioGroup(UI.by.css('#group')).data(group()).chosen).toEqual({ value: '2', label: '2 stars' });
  });

  it('reads the radios of role radio by aria-checked, their value attribute or else their name standing for the value', () => {
    const html = `<div id="group" role="radiogroup" aria-label="Size">
      <span role="radio" aria-checked="false" value="s">Small</span><span role="radio" aria-checked="true">Medium</span></div>`;

    expect(readFrom(html)).toEqual({
      label: 'Size',
      chosen: { value: 'Medium', label: 'Medium' },
      options: [
        { value: 's', label: 'Small' },
        { value: 'Medium', label: 'Medium' },
      ],
      enabled: true,
    });
  });

  it('gives a native radio without a value attribute its name for value, rather than the "on" the browser makes up', () => {
    const html = '<fieldset id="group"><legend>Delivery</legend><label><input type="radio" name="d"> Pickup</label></fieldset>';

    expect(readFrom(html).options).toEqual([{ value: 'Pickup', label: 'Pickup' }]);
  });

  it('reads the names of the group and of its radios with their white space collapsed', () => {
    const html = '<fieldset id="group"><legend>\n  Your\n   rating </legend><label><input type="radio" name="r" value="4">  4\n    stars </label></fieldset>';

    expect(readFrom(html)).toMatchObject({ label: 'Your rating', options: [{ value: '4', label: '4 stars' }] });
  });

  it('takes its label from aria-labelledby, then aria-label, then its legend', () => {
    const labelled = '<span id="title">Delivery</span><div id="group" role="radiogroup" aria-labelledby="title" aria-label="Shipping"></div>';

    expect(readFrom(labelled).label).toBe('Delivery');
    expect(readFrom('<div id="group" role="radiogroup" aria-label="Shipping"></div>').label).toBe('Shipping');
    expect(readFrom('<fieldset id="group"><legend> Delivery </legend></fieldset>').label).toBe('Delivery');
  });

  it('leaves an icon hidden from assistive technologies out of the name of a radio', () => {
    const html = '<div id="group" role="radiogroup" aria-label="Your rating"><span role="radio" aria-checked="false"><span aria-hidden="true">★★★★</span> 4 stars</span></div>';

    expect(readFrom(html).options).toEqual([{ value: '4 stars', label: '4 stars' }]);
  });

  it('takes the name of the group and of its radios from their title when nothing else names them', () => {
    const html = '<div id="group" role="radiogroup" title="Delivery"><input type="radio" value="pickup" title="Pickup"></div>';

    expect(readFrom(html)).toMatchObject({ label: 'Delivery', options: [{ value: 'pickup', label: 'Pickup' }] });
  });

  it('names a radio by its label element when it has neither aria-labelledby nor aria-label', () => {
    const html = '<fieldset id="group"><legend>Delivery</legend><label><input type="radio" name="d" value="std"> Standard</label><input id="exp" type="radio" name="d" value="exp"><label for="exp">Express</label></fieldset>';

    expect(readFrom(html).options).toEqual([
      { value: 'std', label: 'Standard' },
      { value: 'exp', label: 'Express' },
    ]);
  });

  it('reads the radios a component holds in its shadow root', () => {
    document.body.innerHTML = '<div id="group" role="radiogroup" aria-label="Size"><span role="radio" aria-checked="false" value="s">Small</span><size-picker></size-picker></div>';
    const shadow = document.querySelector('size-picker')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<span role="radio" aria-checked="true" value="m">Medium</span>';

    expect(UI.components.radioGroup(UI.by.css('#group')).data(group())).toMatchObject({
      chosen: { value: 'm', label: 'Medium' },
      options: [
        { value: 's', label: 'Small' },
        { value: 'm', label: 'Medium' },
      ],
    });
  });

  it('is disabled by the one rule of disablement, or when none of its radios can be chosen', () => {
    expect(readFrom(STARS.replace('<fieldset id="group"', '<fieldset id="group" disabled')).enabled).toBe(false);
    expect(readFrom('<div id="group" role="radiogroup" aria-disabled="true"><span role="radio">S</span></div>').enabled).toBe(false);
    expect(readFrom(STARS.replaceAll('<input ', '<input disabled ')).enabled).toBe(false);
    expect(readFrom(STARS.replace('<input ', '<input disabled ')).enabled).toBe(true);
  });
});

describe('the radio a choice designates', () => {
  const choice = (value: string, label: string, extra: { valued?: boolean; disabled?: boolean } = {}) => ({ value, label, valued: true, disabled: false, ...extra });
  const STAR_CHOICES: RadioChoices = { disabled: false, options: [choice('1', '1 star'), choice('4', '4 stars ★★★★'), choice('four', '4')] };
  const RATING = { kind: 'role', role: 'radiogroup', name: 'Your rating' } as const;

  it('is the radio of that value first, then the radio of that name', () => {
    expect(choiceAmong(STAR_CHOICES.options, '4')?.value).toBe('4');
    expect(choiceAmong(STAR_CHOICES.options, '1 star')?.value).toBe('1');
    expect(choiceAmong(STAR_CHOICES.options, '5')).toBeUndefined();
  });

  it('is missing when the group shows no radio, or none of that value or name, and the failure lists the radios', () => {
    expect(missingRadio('4', [])?.message).toBe('choose "4": no radio on screen — the radio group is not displayed, or it is empty.');
    expect(missingRadio('5', STAR_CHOICES.options)?.message).toBe(
      'choose "5": no radio of that value or name in the radio group — it offers "1" (1 star), "4" (4 stars ★★★★), "four" (4).',
    );
    expect(missingRadio('4', STAR_CHOICES.options)).toBeUndefined();
  });

  it('is checked by its value inside the group when it is found by its value, whatever name the page computes for it', () => {
    expect(gesturesToChoose(UI.components.radioGroup('Your rating'), '4', STAR_CHOICES)).toEqual([
      { verb: 'check', target: { kind: 'css', value: 'input[type="radio"][value="4"], [role="radio"][value="4"]', within: RATING } },
    ]);
  });

  it('is checked by its name inside the group when it is found by its name', () => {
    expect(gesturesToChoose(UI.components.radioGroup('Your rating'), '1 star', STAR_CHOICES)).toEqual([
      { verb: 'check', target: { kind: 'role', role: 'radio', name: '1 star', within: RATING } },
    ]);
  });

  it('is checked by its name when its value is only its name, the radio having no value attribute', () => {
    const pickup: RadioChoices = { disabled: false, options: [choice('Pickup', 'Pickup', { valued: false })] };

    expect(gesturesToChoose(UI.components.radioGroup('Delivery'), 'Pickup', pickup)).toEqual([
      { verb: 'check', target: { kind: 'role', role: 'radio', name: 'Pickup', within: { kind: 'role', role: 'radiogroup', name: 'Delivery' } } },
    ]);
  });

  it('escapes a value that holds quotes or back slashes in the selector that finds it', () => {
    // happy-dom cannot parse an escaped quote in an attribute selector: Chromium finds the radio by this one.
    const odd: RadioChoices = { disabled: false, options: [choice('a"b\\c', 'Odd')] };

    expect(gesturesToChoose(UI.components.radioGroup(UI.by.css('#group')), 'a"b\\c', odd)[0]?.target).toEqual({
      kind: 'css',
      value: 'input[type="radio"][value="a\\"b\\\\c"], [role="radio"][value="a\\"b\\\\c"]',
      within: { kind: 'css', value: '#group' },
    });
  });

  it('refuses a radio that is disabled, or a group that is, without checking anything', () => {
    const offRadio: RadioChoices = { disabled: false, options: [choice('4', '4 stars', { disabled: true })] };

    expect(() => gesturesToChoose(UI.components.radioGroup('Your rating'), '4', offRadio)).toThrow('choose "4": the radio "4" (4 stars) is disabled, so it cannot be chosen.');
    expect(() => gesturesToChoose(UI.components.radioGroup('Your rating'), '4', { ...STAR_CHOICES, disabled: true })).toThrow(
      'choose "4": the radio group is disabled, so none of its radios can be chosen.',
    );
  });

  describe('a radio the page hides', () => {
    const hidden = (reach: RadioChoices['options'][number]['reach']): RadioChoices => ({ disabled: false, options: [{ ...choice('4', '4 stars'), reach }] });
    const RADIO = { kind: 'css', value: 'input[type="radio"][value="4"], [role="radio"][value="4"]', within: RATING };

    it('is checked through a label that shows, the click acting on the radio', () => {
      expect(gesturesToChoose(UI.components.radioGroup('Your rating'), '4', hidden({ label: { for: 'star-4' } }))).toEqual([
        { verb: 'click', target: { kind: 'css', value: 'label[for="star-4"]', within: RATING }, actsOn: RADIO },
      ]);
    });

    it('is checked through the label around it, found by the id of the radio it holds', () => {
      expect(gesturesToChoose(UI.components.radioGroup('Your rating'), '4', hidden({ label: { holds: 'star-4' } }))).toEqual([
        { verb: 'click', target: { kind: 'css', value: 'label:has([id="star-4"])', within: RATING }, actsOn: RADIO },
      ]);
    });

    it('is left alone when it is chosen already, a click on its star or its label possibly undoing the choice', () => {
      const chosen: RadioChoices = { disabled: false, options: [{ ...choice('4', '4 stars'), checked: true, reach: { label: { for: 'star-4' } } }] };

      expect(gesturesToChoose(UI.components.radioGroup('Your rating'), '4', chosen)).toEqual([]);
    });

    it('is checked through a label that shows by its text inside the group, when the label has no id to find it by', () => {
      expect(gesturesToChoose(UI.components.radioGroup('Your rating'), '4', hidden({ label: { text: '4 stars' } }))).toEqual([
        { verb: 'click', target: { kind: 'text', value: '4 stars', within: RATING }, actsOn: RADIO },
      ]);
    });

    it('is checked through what the group declares the user clicks, given the value of the radio', () => {
      const stars = UI.components.radioGroup('Your rating', { chooseWith: (value) => UI.by.css(`.star[data-value="${value}"]`) });

      expect(gesturesToChoose(stars, '4 stars', hidden({ hidden: true }))).toEqual([{ verb: 'click', target: { kind: 'css', value: '.star[data-value="4"]' }, actsOn: { kind: 'role', role: 'radio', name: '4 stars', within: RATING } }]);
    });

    it('is refused at once when nothing reaches it, saying what to declare', () => {
      expect(() => gesturesToChoose(UI.components.radioGroup('Your rating'), '4', hidden({ hidden: true }))).toThrow(
        'choose "4": the radio "4" (4 stars) cannot be clicked, its input being hidden and no visible label carrying it. ' +
          "Declare what the user clicks with UI.components.radioGroup('Your rating', { chooseWith: (value) => UI.by.… }).",
      );
    });

    it('is refused as disabled before anything else', () => {
      const off: RadioChoices = { disabled: false, options: [{ ...choice('4', '4 stars', { disabled: true }), reach: { hidden: true } }] };

      expect(() => gesturesToChoose(UI.components.radioGroup('Your rating'), '4', off)).toThrow('choose "4": the radio "4" (4 stars) is disabled, so it cannot be chosen.');
    });
  });

  it('still selects the option of a dropdown and refuses an element that offers no choice', () => {
    expect(gesturesToChoose(UI.components.dropdown('Statut'), 'Done')).toEqual([{ verb: 'select', target: { kind: 'label', value: 'Statut' }, option: 'Done' }]);
    expect(() => gesturesToChoose(UI.components.alert('a'), 'x')).toThrow(/UI\.components\.dropdown, UI\.components\.tabs, UI\.components\.menu, UI\.components\.radioGroup/);
  });
});

describe('a radio group of a page the actor chooses in', () => {
  afterEach(() => {
    forgetDrivers();
    forgetDeclaredPages();
    forgetDeclaredSelectors();
  });

  // The page as a browser would show it: each projection runs its own reading on the group, as the driver does.
  // happy-dom lays nothing out: each control gets a box, as a browser gives a radio that shows, so that a click reaches it.
  function pageShowing(html: string) {
    document.body.innerHTML = html;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 10, 10));
    const checks: Adapters.SerializedLocator[] = [];
    const client = {
      async open() {},
      async navigate() {},
      async currentUrl() {
        return '/';
      },
      async readLocalStorage() {
        return {};
      },
      async snapshot(projection: Adapters.DomProjection) {
        const read = new Function(`return (${projection.data})`)() as (element: Element) => unknown;
        return { subject: projection.subject, items: [read(group())] };
      },
      async isVisible() {
        return true;
      },
      async check(locator: Adapters.SerializedLocator) {
        checks.push(locator);
      },
      async close() {},
    } as unknown as Adapters.BrowserClient;
    useDrivers({ browser: Drivers.browser(client) });
    return { checks: () => checks };
  }
  const RATING = { kind: 'role', role: 'radiogroup', name: 'Your rating' } as const;
  const product = (rating: SelectorOf<Kind.RADIOGROUP> = UI.components.radioGroup('Your rating')) => UI.page({ route: '/products/:sku', scope: UI.by.css('main'), access: 'public', description: 'A product', elements: { rating } });
  const HIDDEN_STARS = `<fieldset id="group" role="radiogroup"><legend>Your rating</legend>
    <label><input type="radio" name="rating" value="1"> 1 star <span aria-hidden="true">★</span></label>
    <label><input type="radio" name="rating" value="4"> 4 stars <span aria-hidden="true">★★★★</span></label>
    <input type="hidden" name="rating" value="4"></fieldset>`;

  it('checks the radio of the value asked by its value, whatever name its label shows', async () => {
    const page = pageShowing(HIDDEN_STARS);
    const { screenActor } = await import('../actors/screen-actor');

    await screenActor().choose(product().rating, '4');

    const [checked] = page.checks();
    expect(checked).toEqual({ kind: 'css', value: 'input[type="radio"][value="4"], [role="radio"][value="4"]', within: RATING });
    expect(Array.from(group().querySelectorAll((checked as { value: string }).value)).map((radio) => radio.getAttribute('type'))).toEqual(['radio']);
  });

  it('checks the radio of the name asked when no radio has that value', async () => {
    const page = pageShowing(STARS);
    const { screenActor } = await import('../actors/screen-actor');

    await screenActor().choose(product().rating, '1 star');

    expect(page.checks()).toEqual([{ kind: 'role', role: 'radio', name: '1 star', within: RATING }]);
  });

  it('chooses in a group whose reading the page replaced, reading its radios as the library does', async () => {
    const page = pageShowing(STARS);
    const { screenActor } = await import('../actors/screen-actor');
    const replaced = UI.components.radioGroup('Your rating', { fields: { title: 'legend' } });

    await screenActor().choose(product(replaced).rating, '2');

    expect(page.checks()).toEqual([{ kind: 'css', value: 'input[type="radio"][value="2"], [role="radio"][value="2"]', within: RATING }]);
  });

  it('fails at once on a disabled radio, without checking it', async () => {
    const page = pageShowing(STARS.replace('value="2"', 'value="2" disabled'));
    const { screenActor } = await import('../actors/screen-actor');
    const started = Date.now();

    await expect(screenActor().choose(product().rating, '2')).rejects.toThrow('choose "2": the radio "2" (2 stars) is disabled, so it cannot be chosen.');
    expect(Date.now() - started).toBeLessThan(1000);
    expect(page.checks()).toEqual([]);
  });

  it('says which radios the group offers when none has the value or the name asked, without checking any', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
    try {
      const page = pageShowing(STARS);
      const { screenActor } = await import('../actors/screen-actor');

      const choosing = screenActor().choose(product().rating, '5');
      const failure = expect(choosing).rejects.toThrow('choose "5": no radio of that value or name in the radio group — it offers "1" (1 star), "2" (2 stars), "3" (3 stars).');
      await vi.runAllTimersAsync();
      await failure;
      expect(page.checks()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
