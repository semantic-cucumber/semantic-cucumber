import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { Window } from '../../../../page-window';
import { h } from 'preact';
import { describe, expect, it } from 'vitest';
import { FrontRights } from '../../../../../../src/report/pages/run-report/front/home/FrontRights';
import { rightsCellScreenOf, type FrontRightsScreen } from '../../../../../../src/report/pages/run-report/front/home/front-home-view';
import { renderScreen } from '../../../../../../src/report/shell/start/render-screen';
import { pageContextOf } from '../../../../../../src/report/shell/start/page-context';

const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);
const rights: FrontRightsScreen = {
  title: { key: 'front.rights.title' },
  sub: { key: 'front.rights.sub' },
  reserve: null,
  more: { summary: { key: 'front.more.howToRead' }, body: { key: 'front.rights.how' } },
  groups: [
    {
      label: 'Merchant',
      split: true,
      hint: null,
      columns: [
        { roles: 'admin', invalid: { text: 'expired', hint: { key: 'front.rights.invalidHint' } }, noRole: null },
        { roles: null, invalid: { text: 'revoked', hint: { key: 'front.rights.invalidHint' } }, noRole: null },
        { roles: 'viewer', invalid: null, noRole: null },
        { roles: null, invalid: null, noRole: { key: 'front.rights.noRole' } },
      ],
    },
  ],
  sections: [],
  footer: { label: { key: 'front.rights.pagesTested' }, hint: { key: 'front.rights.pagesTestedHint' }, counts: ['0', '0', '0', '0'] },
};

function roleHeads(): string[] {
  const window = new Window();
  window.document.body.innerHTML = renderScreen(
    ({ view }: { readonly view: FrontRightsScreen }) => h(FrontRights, { rights: view, onPage: () => undefined }),
    rights,
    context,
  );
  return Array.from(window.document.querySelectorAll('th.role')).map((head) => `${head.className}: ${head.textContent}`);
}

function reserveSaid(view: FrontRightsScreen): string | undefined {
  const window = new Window();
  window.document.body.innerHTML = renderScreen(({ view: shown }: { readonly view: FrontRightsScreen }) => h(FrontRights, { rights: shown, onPage: () => undefined }), view, context);
  return window.document.querySelector('.fh-acts-note')?.textContent ?? undefined;
}

describe('the pages crossed by each context, on a run that recorded the gestures of only some scenarios', () => {
  it('say before their matrix how many scenarios feed none of the pages, and nothing once every one was recorded', () => {
    const partly = reserveSaid({ ...rights, reserve: { key: 'front.actions.unmeasured', params: { count: 39 } } });

    expect(partly).toBe('No interaction with the interface was recorded for 39 of your scenarios. These scenarios therefore feed none of the pages listed here.');
    expect(reserveSaid(rights)).toBeUndefined();
  });
});

describe('the role columns of the rights of a front', () => {
  it('says the roles, then the damaged credentials beside them, or that the actor has no role', () => {
    expect(roleHeads()).toEqual(['role invalid: admin · ⚠ expired', 'role invalid: ⚠ revoked', 'role: viewer', 'role: no role']);
  });
});

describe('a cell of the rights where a signed-out user reached a reserved page', () => {
  // Reaching it proves no refusal: the cell says both, the arrival and the refusal still to test.
  it('says the scenarios that reached it, and that its refusal is still to test', () => {
    expect(rightsCellScreenOf({ kind: 'gap', reached: 1, refusals: [], gap: 'reserved' } as never)).toEqual({
      kind: 'gap',
      marks: [{ text: '✓ 1', title: { key: 'front.rights.reached', params: { count: 1 } } }],
      gap: { label: { key: 'front.rights.toTest' }, why: { key: 'front.rights.gapReservedReached' } },
      never: null,
    });
  });

  it('keeps a refusal the actor met as it stood, without the refusal still to test beside it', () => {
    expect(rightsCellScreenOf({ kind: 'gap', reached: 0, refusals: ['🔒 403'], gap: 'reserved' } as never)).toEqual({
      kind: 'gap',
      marks: [{ text: '🔒 403', title: { key: 'front.rights.refusalObserved' } }],
      gap: null,
      never: null,
    });
  });

  it('keeps the refusal to test alone where nobody reached the page', () => {
    expect(rightsCellScreenOf({ kind: 'gap', reached: 0, refusals: [], gap: 'reserved' } as never)).toEqual({
      kind: 'gap',
      marks: [],
      gap: { label: { key: 'front.rights.toTest' }, why: { key: 'front.rights.gapReserved' } },
      never: null,
    });
  });
});
