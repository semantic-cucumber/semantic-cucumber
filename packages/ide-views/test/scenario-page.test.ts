// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderBoxView } from '../src/box-view-html';
import type { MessageToScenarioPage, ScenarioPageMessage } from '../src/messages/scenario-messages';
import { scenarioPage } from '../src/scenario-page';
import { renderSequenceView } from '../src/sequence-view-html';
import { ViewLinks } from '../src/view-links';
import { openInEditor } from './page-in-editor';
import { BOX, SEQUENCE } from './run-views.fixture';
import { TEST_HOST } from './test-host';

const options = {
  labels: { box: 'Box', sequence: 'Séquence', close: 'Échap pour fermer', closeDetail: 'Fermer' },
  run: 'Last run 2026-10-16 14:03',
  stale: 'the feature changed since this run',
};
const VIEWS = { box: renderBoxView(BOX, new ViewLinks()), sequence: renderSequenceView(SEQUENCE) };
const page = scenarioPage(TEST_HOST, VIEWS, options);

const shown = () => (document.getElementById('view-box')!.hidden ? 'sequence' : 'box');
const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the page of a scenario', () => {
  it('names the button that closes a detail in the words it is given', () => {
    openInEditor<MessageToScenarioPage, ScenarioPageMessage>(page);

    expect(document.getElementById('payloads-close')!.getAttribute('aria-label')).toBe('Fermer');
  });

  it('says when the run was, and when the feature changed since', () => {
    expect(page).toContain('<span>Last run 2026-10-16 14:03</span>');
    expect(page).toContain('<span class="stale"><i class="codicon codicon-warning"></i> the feature changed since this run</span>');
  });

  it('offers the full report only when there is one', () => {
    expect(page).not.toContain('id="full"');
    expect(scenarioPage(TEST_HOST, { box: '', sequence: '' }, { ...options, fullReport: 'Open the full report' })).toContain('<a href="#" id="full">Open the full report <i class="codicon codicon-link-external"></i></a>');
  });

  it('switches between the Box and the sequence in the words given, the Box first, and keeps the view chosen', () => {
    const editor = openInEditor<MessageToScenarioPage, ScenarioPageMessage>(page);
    expect(shown()).toBe('box');
    expect(document.querySelector('.switch .on')!.textContent).toBe('Box');

    document.querySelector<HTMLButtonElement>('[data-view="sequence"]')!.click();

    expect(shown()).toBe('sequence');
    expect(document.querySelector('.switch .on')!.textContent).toBe('Séquence');
    expect(editor.kept()).toEqual({ view: 'sequence' });
    expect(document.querySelector('.push')!.textContent).toBe('Échap pour fermer');
  });

  it('opens on the view kept, and on the view the editor asks for', () => {
    const editor = openInEditor<MessageToScenarioPage, ScenarioPageMessage>(page, { view: 'sequence' });
    expect(shown()).toBe('sequence');

    editor.send({ type: 'show', view: 'box' });

    expect(shown()).toBe('box');
  });

  it('shows what a card carried, under its name', () => {
    openInEditor<MessageToScenarioPage, ScenarioPageMessage>(page);

    document.querySelector<HTMLButtonElement>('[data-payload]')!.click();

    expect(document.getElementById('payloads-title')!.textContent).toBe('db:shipments');
    expect(document.getElementById('payloads-body')!.textContent).toBe('{"id":1}');
  });

  it('shows the detail of an arrow of the sequence, under its title', () => {
    openInEditor<MessageToScenarioPage, ScenarioPageMessage>(page);

    document.querySelector('[data-detail]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(document.getElementById('payloads-title')!.textContent).toBe(SEQUENCE.arrows[0]!.detail!.title);
  });

  it('runs the command of a link by its index, and opens the full report', () => {
    const editor = openInEditor<MessageToScenarioPage, ScenarioPageMessage>(scenarioPage(TEST_HOST, VIEWS, { ...options, fullReport: 'Open the full report' }));

    document.querySelector<HTMLAnchorElement>('[data-command]')!.click();
    document.querySelector<HTMLAnchorElement>('#full')!.click();

    expect(editor.posted).toEqual([{ type: 'command', index: 0 }, { type: 'openFullReport' }]);
  });

  it('closes on Escape unless a payload is open', () => {
    const editor = openInEditor<MessageToScenarioPage, ScenarioPageMessage>(page);

    press('Escape');
    document.querySelector<HTMLButtonElement>('[data-payload]')!.click();
    press('Escape');

    expect(editor.posted).toEqual([{ type: 'close' }]);
  });
});
