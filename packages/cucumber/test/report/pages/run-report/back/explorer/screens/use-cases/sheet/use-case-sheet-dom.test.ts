// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { h, render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { PageContextRoot, pageContextOf } from '../../../../../../../../../src/report/shell/start/page-context';
import type { UseCaseSheetScreen } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet-view';
import { UseCaseSheet } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/sheet/UseCaseSheet';

const translate = createTranslator(CATALOGS.en, 'en');

const bare: UseCaseSheetScreen = {
  name: 'Place an order',
  eyebrow: { key: 'action.dialog.eyebrow', params: { domain: 'Ordering' } },
  meta: { constant: 'PLACE_ORDER' },
  figures: [],
  cases: [],
  dependencies: null,
  rights: [],
  contexts: null,
  effects: [],
  genericNote: null,
  undeclared: null,
  unverified: null,
};

function drawn(sheet: Partial<UseCaseSheetScreen>): HTMLElement {
  document.body.innerHTML = '<div id="detailBody"></div>';
  const body = document.getElementById('detailBody')!;
  render(h(PageContextRoot.Provider, { value: pageContextOf('en', translate as never) }, h(UseCaseSheet, { sheet: { ...bare, ...sheet } })), body);
  return body;
}

const clean = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
const texts = (root: Element, selector: string) => Array.from(root.querySelectorAll(selector)).map((element) => clean(element.textContent));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the head and the figures of a use case sheet', () => {
  it('names the use case under its domain, its constant beside it', () => {
    const body = drawn({});

    expect([
      clean(body.querySelector('.sheet-title .eyebrow')?.textContent),
      body.querySelector('h3.uc-dlg-h')?.textContent,
      body.querySelector('.sheet-meta')?.textContent,
    ]).toEqual(['Use case · Ordering', 'Place an order', 'PLACE_ORDER']);
  });

  it('warns in place of the constant when the use case has no business name', () => {
    const body = drawn({ meta: { badge: { key: 'action.toName' } } });

    expect(body.querySelector('.sheet-meta > span.badge.badge--warning')?.textContent).toBe(translate('action.toName'));
  });

  it('says the cases left out of the score under the figure that scores them', () => {
    const body = drawn({
      figures: [
        {
          value: '1 / 2',
          label: { key: 'events.figure.cases' },
          split: {
            scored: { list: ['1 covered', '1 not covered'], as: 'dots' },
            leftOut: { key: 'action.figure.leftOut', params: { cases: '1 undetermined' } },
          },
        },
      ],
    });

    expect(texts(body, '.sheet-figures > div > *')).toEqual([
      '1 / 2',
      translate('events.figure.cases'),
      '1 covered · 1 not covered',
      translate('action.figure.leftOut', { cases: '1 undetermined' }),
    ]);
    expect(body.querySelectorAll('small.sheet-figures__split')).toHaveLength(2);
  });

  it('titles the cases with the catalog wording, its markup kept', () => {
    const body = drawn({});

    expect(body.querySelector('.subh')?.innerHTML).toBe(translate('action.expectedCases'));
  });
});

describe('the cases of a use case sheet', () => {
  const row = {
    tone: 'ok',
    label: 'Nominal',
    status: { tone: 'ok' as const, text: { key: 'common.covered' as const } },
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: '',
  };

  it('heads the cases of a trigger with its name and its routes', () => {
    const body = drawn({ cases: [{ ...row, trigger: { name: 'OrderPlaced', routes: { list: ['POST /orders', 'PUT /orders'], as: 'dots' } } }] });

    const head = body.querySelector('tr.cases-trigger > th[colspan="5"]')!;
    expect([head.textContent, head.querySelector('.cases-trigger-routes')?.textContent]).toEqual([
      'OrderPlaced POST /orders · PUT /orders',
      'POST /orders · PUT /orders',
    ]);
  });

  it('shows a dash where a case has no answer and no context', () => {
    const body = drawn({ cases: [row] });

    const cells = body.querySelectorAll('tbody tr td');
    expect([cells[2]?.innerHTML, cells[3]?.innerHTML]).toEqual(['<span class="muted">—</span>', '<span class="muted">—</span>']);
  });

  it('explains a status by its hint, and lists its answers apart', () => {
    const body = drawn({
      cases: [
        {
          ...row,
          status: { tone: 'muted', text: { key: 'case.notApplicable' }, hint: { key: 'case.notApplicableHint' } },
          outcomes: [
            { code: '201', tone: 'ok' },
            { code: '400', tone: 'caution' },
          ],
        },
      ],
    });

    const status = body.querySelector('tbody td:nth-child(2) > span')!;
    expect([status.className, status.getAttribute('title'), status.textContent]).toEqual(['muted', translate('case.notApplicableHint'), translate('case.notApplicable')]);
    expect(Array.from(body.querySelectorAll('tbody span.code')).map((code) => `${code.className}:${code.textContent}`)).toEqual(['code http-ok:201', 'code http-caution:400']);
    expect(body.querySelector('tbody td:nth-child(3)')?.textContent).toBe('201 400');
  });

  it('gives the context of a case, its facts then its authentications, a key before each of these', () => {
    const body = drawn({ cases: [{ ...row, facts: ['an order', 'a cart'], authentications: ['no credentials'] }] });

    const context = body.querySelector('tbody td:nth-child(4)')!;
    expect(context.textContent).toBe('an order · a cart · 🔑 no credentials');
    expect(context.querySelector('.auth')?.getAttribute('title')).toBe(translate('action.authVariation'));
  });
});

describe('the dependencies, rights and contexts of a use case sheet', () => {
  it('lists each dependency with its failure, its role when it has one, and its operations', () => {
    const body = drawn({
      dependencies: {
        summary: null,
        entries: [
          {
            failure: { tone: 'ok', text: { key: 'action.failureTested' } },
            system: 'stock',
            role: { key: 'action.role.read' },
            ops: { list: ['GET /stock'], as: 'comma' },
          },
          { failure: { tone: 'miss', text: { key: 'action.untestedLower' } }, system: 'mail', role: null, ops: { list: ['send'], as: 'comma' } },
        ],
      },
    });

    expect(clean(body.querySelector('details.depline summary')?.textContent)).toBe(translate('action.dependencyDown'));
    expect(texts(body, 'details.depline li')).toEqual([
      `${translate('action.failureTested')} — stock · ${translate('action.role.read')} (GET /stock)`,
      `${translate('action.untestedLower')} — mail (send)`,
    ]);
  });

  it('marks each actor with the glyph of its right, coloured by it', () => {
    const body = drawn({ rights: [{ actor: 'alice', mark: 'forbidden', glyph: '✗', said: 'forbidden' }] });

    expect(body.querySelector('ul.rights-inline li')?.innerHTML.replace(/ data-shown="[^"]*"/g, '')).toBe(
      '<span class="who">alice</span><span class="st-no">✗</span> <span class="muted">forbidden</span>',
    );
  });

  it('writes in full, faded, a right no run proved, the sheet reading the same by touch, keyboard and print', () => {
    const said = 'allowed, not proven (expected in a scenario not played)';
    const body = drawn({ rights: [{ actor: 'alice', mark: 'allowed', glyph: '✓', said, faded: true }] });

    const right = body.querySelector('ul.rights-inline li');
    expect(right?.classList.contains('unproven-text')).toBe(true);
    expect(right?.querySelector('.muted')?.textContent).toBe(said);
    expect(right?.querySelector('.unproven-info')).toBeNull();
  });

  it('writes in full, faded, a code of a context no run proved', () => {
    const said = 'covers, not proven (expected in a failed scenario)';
    const body = drawn({
      contexts: [
        {
          actor: 'customer',
          roles: ['reader'],
          scopes: [],
          relation: null,
          empty: null,
          outcomes: [
            { code: '200', tone: 'ok', verdict: { tone: 'ok', text: { key: 'rights.unproven.failed', params: { grant: { key: 'context.covers' } } } }, faded: true },
            { code: '403', tone: 'caution', verdict: { tone: 'role', text: { key: 'context.role' } } },
          ],
        },
      ],
    });

    expect(Array.from(body.querySelectorAll('table.ctx .unproven-text')).map((each) => each.textContent)).toEqual([said]);
    expect(texts(body, 'table.ctx tr td:nth-child(2)')).toEqual([`200 ${said} · 403 ${translate('context.role')}`]);
  });

  it('says a context without role by a dash or by its wording, and joins its answers', () => {
    const verdict = { tone: 'ok' as const, text: { key: 'context.covers' as const } };
    const body = drawn({
      contexts: [
        { actor: 'customer', roles: [], scopes: [], relation: null, empty: 'dash', outcomes: [{ code: '200', tone: 'ok', verdict }] },
        {
          actor: 'customer',
          roles: [],
          scopes: [],
          relation: null,
          empty: { key: 'context.noRole' },
          outcomes: [
            { code: '200', tone: 'ok', verdict },
            { code: '403', tone: 'caution', verdict },
          ],
        },
      ],
    });

    expect(Array.from(body.querySelectorAll('td.ctx-who')).map((cell) => cell.innerHTML.replace(/ data-shown="[^"]*"/g, ''))).toEqual([
      '<span class="ctx-actor">customer</span> <span class="muted">—</span>',
      `<span class="ctx-actor">customer</span> <span class="ctx-role">${translate('context.noRole')}</span>`,
    ]);
    expect(texts(body, 'table.ctx tr td:nth-child(2)')).toEqual([
      `200 ${translate('context.covers')}`,
      `200 ${translate('context.covers')} · 403 ${translate('context.covers')}`,
    ]);
  });
});

describe('the effects and the undeclared of a use case sheet', () => {
  it('draws the icon of a mail, of an event, of a page and of the states of the service, none for another family', () => {
    const effect = (family: string) => ({ family, label: family, generic: false, system: 'outbox', nature: family });
    const body = drawn({ effects: ['mail', 'event', 'ui', 'database', 'cache', 'storage', 'grpc'].map(effect) });

    expect(Array.from(body.querySelectorAll('.fx')).map((line) => line.querySelector('svg')?.getAttribute('class') ?? null)).toEqual([
      'fxi mail',
      'fxi evt',
      'fxi ui',
      'fxi db',
      'fxi store',
      'fxi store',
      null,
    ]);
  });

  it('stars a generic effect and explains it under the effects', () => {
    const body = drawn({
      effects: [{ family: 'mail', label: 'sent', generic: true, system: 'outbox', nature: 'mail' }],
      genericNote: { key: 'action.genericNote' },
    });

    expect(body.querySelector('.fx b')?.innerHTML.replace(/ data-shown="[^"]*"/g, '')).toBe('sent<sup>*</sup>');
    expect(clean(body.querySelector('.fx + p.muted')?.textContent)).toBe(clean(translate('action.genericNote').replace(/<[^>]+>/g, '')));
  });

  it('folds under their count, kind by kind, the calls observed without being verified', () => {
    const body = drawn({
      unverified: {
        title: { key: 'unverified.title', params: { count: 2 } },
        why: { key: 'unverified.why' },
        groups: [
          { label: { key: 'unverified.authentication' }, routes: ['POST /token'] },
          { label: { key: 'unverified.duringLoading' }, routes: ['GET /flags'] },
        ],
      },
    });

    expect(texts(body, 'details.unverified summary')).toEqual([translate('unverified.title', { count: 2 })]);
    expect(texts(body, 'details.unverified .unverified-kind')).toEqual([translate('unverified.authentication'), translate('unverified.duringLoading')]);
    expect(texts(body, 'details.unverified li')).toEqual(['POST /token', 'GET /flags']);
  });

  it('lists the tables and the calls touched undeclared', () => {
    const body = drawn({
      undeclared: {
        tables: [{ table: 'orders', database: 'shop', said: { key: 'action.undeclaredTable' } }],
        calls: [{ route: 'GET /stock', said: { key: 'action.undeclaredCall' } }],
      },
    });

    expect(texts(body, 'ul.undeclared li')).toEqual([
      `orders shop · ${translate('action.undeclaredTable')}`,
      `GET /stock ${translate('action.undeclaredCall')}`,
    ]);
  });
});
