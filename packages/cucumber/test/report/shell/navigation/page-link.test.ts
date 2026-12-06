// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { h, render } from 'preact';
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAddress, useCommand, type PageCommands, type PageNavigation, type ReportAddress } from '../../../../src/report/shell/navigation/page-link';
import { renderScreen } from '../../../../src/report/shell/start/render-screen';
import { pageContextOf } from '../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../src/report/shell/start/take-over';

const translate = createTranslator(CATALOGS.en, 'en') as never;

/** The navigation of the page as the template keeps it: who says what it shows, who applies an address, what is recorded. */
function navigationOfThePage() {
  const describers: (() => ReportAddress)[] = [];
  const appliers: ((address: ReportAddress) => void)[] = [];
  const recorded: boolean[] = [];
  const navigation: PageNavigation = {
    describe: (describer) => describers.push(describer),
    onApply: (applier) => appliers.push(applier),
    record: (push) => recorded.push(push),
  };
  const described = () => Object.assign({}, ...describers.map((describe) => describe()));
  const apply = (address: ReportAddress) => appliers.forEach((applyOne) => applyOne(address));
  return { navigation, described, apply, recorded };
}

/** A screen filtered by the reader: its filter is its address, and the page may ask it for another filter. */
function Filtered() {
  const [filter, setFilter] = useState('');
  const record = useAddress(
    () => (filter === '' ? {} : { problem: filter }),
    (address) => setFilter(address.problem ?? ''),
  );
  useCommand('filterOn', (chosen: string) => setFilter(chosen));
  return h(
    'button',
    {
      type: 'button',
      onClick: () => {
        setFilter('noResult');
        record(true);
      },
    },
    filter || 'all',
  );
}

function pageWith(navigation: PageNavigation, commands: PageCommands): void {
  document.body.innerHTML = '<section data-screen="filtered"></section><script type="application/json" id="filteredView">{}</script>';
  takeOverScreens({ filtered: Filtered as never }, document, pageContextOf('en', translate, {}, undefined, { navigation, commands }));
}

const shown = () => document.querySelector('[data-screen="filtered"]')!.textContent;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a screen and the address of the page', () => {
  it('says what it shows to the navigation of the page, its latest state', () => {
    const page = navigationOfThePage();
    pageWith(page.navigation, {});

    expect(page.described()).toEqual({});
    document.querySelector<HTMLButtonElement>('[data-screen="filtered"] button')!.click();

    expect(page.described()).toEqual({ problem: 'noResult' });
  });

  it('records the address of a gesture, as a new entry of the history when the gesture asks it', () => {
    const page = navigationOfThePage();
    pageWith(page.navigation, {});

    document.querySelector<HTMLButtonElement>('[data-screen="filtered"] button')!.click();

    expect(page.recorded).toEqual([true]);
  });

  it('shows again what an address applied by the page names, as Back or a link opened asks', () => {
    const page = navigationOfThePage();
    pageWith(page.navigation, {});

    page.apply({ problem: 'missingStub' });

    expect(shown()).toBe('missingStub');
  });
});

describe('a command a screen lends the page', () => {
  it('is called by the page through the bridge, and changes the screen', () => {
    const commands: PageCommands = {};
    pageWith(navigationOfThePage().navigation, commands);

    commands.filterOn!('undeclaredTable');

    expect(shown()).toBe('undeclaredTable');
  });

  it('is withdrawn when its screen leaves the page, so a call does nothing', () => {
    const commands: PageCommands = {};
    pageWith(navigationOfThePage().navigation, commands);

    render(null, document.querySelector<HTMLElement>('[data-screen="filtered"]')!);

    expect(commands.filterOn).toBeUndefined();
  });
});

describe('a screen rendered in Node', () => {
  it('neither says nor lends anything: no page is there to listen', () => {
    const navigation = { describe: vi.fn(), onApply: vi.fn(), record: vi.fn() };
    const commands: PageCommands = {};

    renderScreen(Filtered as never, {} as never, pageContextOf('en', translate, {}, undefined, { navigation, commands }));

    expect(navigation.describe).not.toHaveBeenCalled();
    expect(navigation.onApply).not.toHaveBeenCalled();
    expect(commands).toEqual({});
  });
});
