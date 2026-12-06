// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_NAVIGATION, type PageCommands } from '../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../src/report/shell/start/take-over';
import { RightsScreen } from '../../../../../../src/report/pages/run-report/back/rights/RightsScreen';
import type { RightsScreen as RightsView } from '../../../../../../src/report/pages/run-report/back/rights/rights-view';

const translate = createTranslator(CATALOGS.en, 'en');
const titleOf = (actor: string) => ({ key: 'rights.actionsByDomain', params: { actor } }) as const;

const view = (over: Partial<RightsView> = {}): RightsView => ({
  blind: false,
  segments: [
    {
      segment: 'human',
      label: { key: 'explore.segment.people' },
      icon: 'person',
      cards: [
        { actor: 'alice', name: 'Alice', count: { key: 'common.actions', params: { count: 2 } } },
        { actor: 'bob', name: 'Bob', count: { key: 'common.actions', params: { count: 1 } } },
      ],
    },
    {
      segment: 'system',
      label: { key: 'rights.segment.system' },
      icon: 'machine',
      cards: [{ actor: 'billing', name: 'Billing', count: { key: 'common.actions', params: { count: 1 } } }],
    },
  ],
  details: [
    {
      actor: 'alice',
      title: titleOf('Alice'),
      domains: [
        {
          label: 'Orders',
          count: 2,
          actions: [
            { action: 'Place an order', mark: 'allowed', glyph: '✓' },
            { action: 'Cancel an order', mark: 'forbidden', glyph: '🔒' },
          ],
        },
      ],
    },
    {
      actor: 'bob',
      title: titleOf('Bob'),
      domains: [{ label: 'Orders', count: 1, actions: [{ action: 'Place an order', mark: 'unauthenticated', glyph: '🔑' }] }],
    },
    {
      actor: 'billing',
      title: titleOf('Billing'),
      domains: [{ label: 'Invoices', count: 1, actions: [{ action: 'Send an invoice', mark: 'neutralised', glyph: '⊘' }] }],
    },
  ],
  grids: [
    {
      kind: 'human',
      heading: { key: 'explore.segment.people' },
      actors: [
        { actor: 'alice', name: 'Alice' },
        { actor: 'bob', name: 'Bob' },
      ],
      domains: [
        {
          label: 'Orders',
          rows: [
            {
              action: 'Cancel an order',
              cells: [
                { mark: 'forbidden', glyph: '🔒', tone: 'refused', title: ['Alice', 'forbidden', 'role'] },
                { mark: 'neutralised', glyph: '⊘', tone: 'neutralised', title: ['Bob', 'neutralised'] },
              ],
            },
            {
              action: 'Place an order',
              cells: [
                { mark: 'allowed', glyph: '✓', tone: 'allowed', title: ['Alice', 'allowed'] },
                { mark: 'unknown', glyph: '–', tone: 'none', title: ['Bob', 'unknown'] },
              ],
            },
          ],
        },
      ],
    },
  ],
  ...over,
});

function openRights(shown: RightsView, openDetail: (useCase: string) => void = () => undefined): void {
  const context = pageContextOf(
    'en',
    createTranslator(CATALOGS.en, 'en') as never,
    {},
    { tagsAddress: null, served: false, site: false, file: true },
    { navigation: NO_NAVIGATION, commands: { openDetail: openDetail as PageCommands[string] } },
  );
  document.body.innerHTML = `<section class="panel" id="p-rights" data-screen="rights"></section><script type="application/json" id="rightsView">${JSON.stringify(shown)}</script>`;
  takeOverScreens({ rights: RightsScreen }, document, context);
}

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const presentationButton = (presentation: string) => element(`#rightsSwitch [data-view="${presentation}"]`);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the presentation of the rights tab', () => {
  it('opens by actor, the segments of actors shown and the matrix hidden', () => {
    openRights(view());

    expect(presentationButton('actor').className).toBe('on');
    expect(presentationButton('table').classList.contains('on')).toBe(false);
    expect(element('#viewActor').hidden).toBe(false);
    expect(element('#actorSeg').hidden).toBe(false);
    expect(element('#viewTable').hidden).toBe(true);
  });

  it('shows the matrix alone once asked, the button left behind keeping an empty class as a switch of the page does', () => {
    openRights(view());

    presentationButton('table').click();

    expect(presentationButton('table').className).toBe('on');
    expect(presentationButton('actor').getAttribute('class')).toBe('');
    expect(element('#viewTable').hidden).toBe(false);
    expect(element('#viewActor').hidden).toBe(true);
    expect(element('#actorSeg').hidden).toBe(true);
  });
});

describe('the rights read actor by actor', () => {
  it('opens a segment on its first actor, marked as chosen, with the detail of that actor', () => {
    openRights(view());

    expect(all('#actorCards .acard.on').map((card) => card.dataset.actor)).toEqual(['alice']);
    expect(element('#actorView .rights-h').textContent).toBe(translate('rights.actionsByDomain', { actor: 'Alice' }));
  });

  it('shows the detail of the actor chosen, the only card marked', () => {
    openRights(view());

    element('#actorCards .acard[data-actor="bob"]').click();

    expect(all('#actorCards .acard.on').map((card) => card.dataset.actor)).toEqual(['bob']);
    expect(element('#actorView .rights-h').textContent).toBe(translate('rights.actionsByDomain', { actor: 'Bob' }));
  });

  it('opens another segment on its own first actor, its button the one marked', () => {
    openRights(view());

    element('#actorSeg [data-seg="system"]').click();

    expect(element('#actorSeg [data-seg="system"]').className).toBe('on');
    expect(element('#actorSeg [data-seg="human"]').classList.contains('on')).toBe(false);
    expect(all('#actorCards .acard').map((card) => card.dataset.actor)).toEqual(['billing']);
    expect(element('#actorView .rights-h').textContent).toBe(translate('rights.actionsByDomain', { actor: 'Billing' }));
  });

  it('colours each mark of an actor by what it says: allowed apart, refused alike whatever the reason', () => {
    openRights(view());

    expect(all('#actorView .act-row > span:first-child > span').map((mark) => mark.className)).toEqual(['st-ok', 'st-no']);
    element('#actorCards .acard[data-actor="bob"]').click();
    expect(all('#actorView .act-row > span:first-child > span').map((mark) => mark.className)).toEqual(['st-no']);
  });

  it('opens the sheet of the use case an actor’s line names', () => {
    const openDetail = vi.fn();
    openRights(view(), openDetail);

    all('#actorView .act-row')[1]!.click();

    expect(openDetail).toHaveBeenCalledWith('Cancel an order');
  });
});

describe('the rights matrix', () => {
  it('tints each cell by its tone, a cell without one left plain', () => {
    openRights(view());

    expect(all('#rightsTables td:not(.act)').map((cell) => cell.getAttribute('class'))).toEqual(['cell-no', 'cell-neu', 'cell-ok', '']);
  });

  it('colours each mark of a cell by what it says', () => {
    openRights(view());

    expect(all('#rightsTables td:not(.act) > span').map((mark) => mark.className)).toEqual(['st-no', 'st-neu', 'st-ok', 'st-unk']);
  });

  it('tells in a cell’s tip the actor, the grant and its cause, separated by a middle dot', () => {
    openRights(view());

    expect(all('#rightsTables td:not(.act)')[0]!.title).toBe('Alice · forbidden · role');
  });

  it('opens the sheet of the use case from its name and from any of its cells', () => {
    const openDetail = vi.fn();
    openRights(view(), openDetail);

    element('#rightsTables td.act').click();
    all('#rightsTables td:not(.act)')[3]!.click();

    expect(openDetail.mock.calls).toEqual([['Cancel an order'], ['Place an order']]);
  });
});

describe('the blind note of the rights tab', () => {
  it('says what is missing, what it costs and the remedy when the nature of no actor is known', () => {
    openRights(view({ blind: true }));

    expect(element('#rightsBlind').hidden).toBe(false);
    expect(all('#rightsBlind .blind-note > span').map((part) => part.className)).toEqual(['blind-what', 'blind-effect', 'blind-fix']);
  });

  it('stays hidden and empty when the natures are known', () => {
    openRights(view());

    expect(element('#rightsBlind').hidden).toBe(true);
    expect(element('#rightsBlind').children).toHaveLength(0);
  });
});

describe('the mark of a leak', () => {
  const leaking = view({
    details: [{ actor: 'alice', title: titleOf('Alice'), domains: [{ label: 'Orders', count: 1, actions: [{ action: 'Cancel an order', mark: 'possibleLeak', glyph: '🔓' }] }] }],
    grids: [
      {
        kind: 'human',
        heading: { key: 'explore.segment.people' },
        actors: [{ actor: 'alice', name: 'Alice' }],
        domains: [{ label: 'Orders', rows: [{ action: 'Cancel an order', cells: [{ mark: 'possibleLeak', glyph: '🔓', tone: 'possibleLeak', title: ['Alice', 'possibleLeak'] }] }] }],
      },
    ],
  });

  it('fades the mark a right no run proved expects, in the matrix and the detail, its reason read aloud once', () => {
    const said = { key: 'rights.unproven.notPlayed', params: { grant: { key: 'grant.allowed' } } } as const;
    const unproven: RightsView = {
      ...leaking,
      details: [{ actor: 'alice', title: titleOf('Alice'), domains: [{ label: 'Orders', count: 1, actions: [{ action: 'Cancel an order', mark: 'allowed', glyph: '✓', unproven: said }] }] }],
      grids: [{ ...leaking.grids[0]!, domains: [{ label: 'Orders', rows: [{ action: 'Cancel an order', cells: [{ mark: 'allowed', glyph: '✓', tone: 'none', title: ['Alice', said], unproven: said }] }] }] }],
    };
    openRights(unproven);

    for (const place of ['#viewTable .rights', '#viewActor']) {
      expect(all(`${place} .st-ok.faded`)).toHaveLength(1);
      expect(all(`${place} .unproven-info`).map((info) => info.getAttribute('aria-hidden'))).toEqual(['true']);
      expect(all(`${place} .mark-text`).map((text) => text.textContent)).toEqual([translate(said.key, { grant: translate('grant.allowed') })]);
    }
  });

  it('says in the legend what a faded mark means', () => {
    openRights(leaking);

    expect(all('#viewTable .legend .faded')).toHaveLength(1);
    expect(all('#viewTable .legend [data-i18n="rights.legend.unproven"]')).toHaveLength(1);
  });

  it('draws a broken lock in the matrix, in the detail of an actor and in the legend', () => {
    openRights(leaking);

    expect(all('#viewTable .rights .st-leak svg.broken-lock')).toHaveLength(1);
    expect(all('#viewActor .st-leak svg.broken-lock')).toHaveLength(1);
    expect(all('#viewTable .legend .st-leak svg.broken-lock')).toHaveLength(1);
  });

  it('unfolds the unmeasured mark of the legend on how it comes about, for a write and for a read', () => {
    openRights(leaking);

    const unfolding = document.querySelector('#viewTable .legend details');
    expect(unfolding?.querySelector('summary [data-i18n]')?.getAttribute('data-i18n')).toBe('rights.legend.unmeasured');
    expect(Array.from(unfolding?.querySelectorAll('p[data-i18n]') ?? []).map((paragraph) => paragraph.getAttribute('data-i18n'))).toEqual([
      'rights.legend.unmeasured.write',
      'rights.legend.unmeasured.read',
    ]);
  });

  it('keeps the glyph as the text of the mark, for whoever does not see the drawing', () => {
    openRights(leaking);

    expect(element('#viewTable .rights .st-leak').textContent).toBe('🔓');
  });
});
