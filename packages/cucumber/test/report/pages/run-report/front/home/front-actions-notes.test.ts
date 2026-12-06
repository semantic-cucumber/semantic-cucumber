import { h } from 'preact';
import { render } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { FrontActions } from '../../../../../../src/report/pages/run-report/front/home/FrontActions';
import type { FrontActionsScreen } from '../../../../../../src/report/pages/run-report/front/home/front-home-view';
import { PageContextRoot, pageContextOf } from '../../../../../../src/report/shell/start/page-context';

const actions = {
  title: { key: 'front.actions.title' },
  count: 0,
  sub: { key: 'front.actions.title' },
  more: { summary: { key: 'front.actions.title' }, body: { key: 'front.actions.title' } },
  notes: [
    { key: 'front.actions.unmeasured', params: { count: 2 } },
    { key: 'front.actions.untraced', params: { count: 3 } },
  ],
  none: { key: 'front.actions.title' },
  cards: [],
  seeAll: null,
} as unknown as FrontActionsScreen;

function notesShownIn(language: 'en' | 'fr'): string[] {
  const context = pageContextOf(language, createTranslator(CATALOGS[language], language) as never);
  const page = render(h(PageContextRoot.Provider, { value: context }, h(FrontActions, { actions, onPage: () => undefined })));
  return [...page.matchAll(/<p class="fh-acts-note"[^>]*>(.*?)<\/p>/g)].map((match) => match[1] ?? '');
}

describe('the notes under the weak pages of a front', () => {
  it.each(['en', 'fr'] as const)('each end on one full stop, in %s', (language) => {
    const notes = notesShownIn(language);

    expect(notes).toHaveLength(2);
    expect(notes.map((note) => /[^.]\.$/.test(note))).toEqual([true, true]);
  });
});
