// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { Command, ComposedStep, ComposerView, ObservedItem } from '@semantic-cucumber/cucumber/lsp-protocol';

import { renderComposerBox } from '../src/composer-box-html';
import type { ObservedTexts } from '../src/observed-html';
import { ViewLinks } from '../src/view-links';

const TEXTS: ObservedTexts = { heading: 'What the act touched: drop each on a Then', systemToName: 'system to name', allPlaced: 'Everything the act touched is placed', running: 'Running the scenario…', blocking: 'decisions left', proposed: 'proposals to confirm', served: 'answered {count} calls of the act', newThen: 'Drop an effect here for a new Then', newGiven: 'Drop an input here for a new Given', detach: 'Detach from this step' };

const reveal: Command<'semanticCucumber.reveal'> = { title: '', command: 'semanticCucumber.reveal', arguments: [{ location: { uri: 'file:///p/steps.ts', range: { start: { line: 4, character: 0 }, end: { line: 4, character: 0 } } } }] };
const fill: Command<'semanticCucumber.startWizard'> = { title: 'Create its definition', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'definition', composed: { uri: 'file:///p/a.feature', text: '', step: 2 } }] };
const migrate: Command<'semanticCucumber.startWizard'> = { title: 'Migrate it', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'definition', at: { uri: 'file:///p/a.feature', range: { start: { line: 3, character: 0 }, end: { line: 3, character: 0 } } } }] };
const present: Command<'semanticCucumber.startWizard'> = { title: 'Present Carol', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'presentation', composed: { uri: 'file:///p/a.feature', text: '', step: 3 } }] };

const step = (fields: Partial<ComposedStep> & Pick<ComposedStep, 'line' | 'keyword' | 'text'>): ComposedStep => ({ fromBackground: false, state: 'semantic', absence: false, type: 'State set up', systems: [], ...fields });

const VIEW: ComposerView = {
  title: 'Support refunds an order',
  steps: [
    step({ line: 3, keyword: 'Given', text: 'Alice is a customer', fromBackground: true, type: 'Actor introduced' }),
    step({ line: 1, keyword: 'Given', text: 'Alice paid the order "o-2"', mark: 'partial', systems: [{ name: { text: 'ordersDb', link: reveal }, kind: 'SqlDatabase', kindLabel: 'SQL database' }, { name: { text: 'payments' }, kind: 'ExternalApi', kindLabel: 'External API', part: 'refundPayment' }], definition: { text: 'steps/steps.ts:5', link: reveal } }),
    step({ line: 2, keyword: 'Given', text: 'the payment provider can refund', state: 'undefined', mark: 'fill', type: 'to define', fill }),
    step({ line: 3, keyword: 'When', text: 'Carol refunds the order "o-2"', mark: 'done', type: 'Action', useCase: { name: { text: 'Refund an order', link: reveal }, routes: ['POST /orders/:id/refund'] }, warning: 'Carol is not presented in this scenario', present }),
    step({ line: 4, keyword: 'Then', text: 'Carol receives 200', mark: 'done', type: 'Status check' }),
    step({ line: 5, keyword: 'Then', text: 'the payment provider is never called', mark: 'done', absence: true, type: 'Fact check' }),
    step({ line: 3, keyword: 'Given', text: 'the clock is frozen', fromBackground: true, state: 'plain', type: 'plain step, to migrate', fill: migrate }),
  ],
  box: {
    hint: 'Click a dashed box to fill it, a plain step to migrate it.',
    triggers: { heading: 'Actors', steps: [0], empty: 'no actor yet' },
    inputs: { heading: 'Given', steps: [1, 2, 6], empty: 'no Given yet' },
    core: { heading: 'Use case', steps: [3], empty: 'no When yet' },
    outputs: { heading: 'Then', steps: [5], empty: 'no Then yet' },
    statuses: [{ step: 4, code: '200', intention: 'passed' }],
  },
  tasks: [],
  write: 'Add to the feature',
};

function shown(html: string, selector: string): Element | null {
  const page = document.createElement('div');
  page.innerHTML = html;
  return page.querySelector(selector);
}

const region = (html: string, name: 'triggers' | 'side in' | 'side out' | 'core') => shown(html, `.${name.replace(' ', '.')}`)?.innerHTML ?? '';

describe('the Box of a scenario being composed', () => {
  const html = renderComposerBox(VIEW, new ViewLinks(), TEXTS);

  it('says what a click on a card does', () => {
    expect(html).toContain('<div class="box-hint">Click a dashed box to fill it, a plain step to migrate it.</div>');
  });

  it('puts the steps that present an actor above, faded when they come from the background', () => {
    expect(region(html, 'triggers')).toContain('<div class="trigger background" data-step="0">');
    expect(region(html, 'triggers')).toContain('Alice is a customer');
  });

  it('makes each other Given a card under its heading, naming what it does and the systems it touches, its code a link', () => {
    const inputs = region(html, 'side in');
    expect(inputs).toContain('<div class="side-title">Given</div>');
    expect(inputs).toContain('<div class="card" data-step="1"><i class="codicon codicon-edit card-done partial"></i><i class="codicon codicon-database card-icon"></i>');
    expect(inputs).toContain('<div class="card-type">State set up</div><div class="card-label">ordersDb</div><div class="card-label">payments · refundPayment</div>');
    expect(inputs).toMatch(/<a href="#" data-command="\d+">steps\/steps\.ts:5<\/a>/);
  });

  it('draws a step to define dashed, the whole card opening its assistant', () => {
    expect(region(html, 'side in')).toContain('<div class="card undefined" data-step="2" data-fill="2"><i class="codicon codicon-circle-large-outline card-icon"></i>');
    expect(region(html, 'side in')).toContain('<a href="#" data-fill="2">→ Create its definition</a>');
  });

  it('offers to migrate a plain step of the background where the feature holds it', () => {
    expect(region(html, 'side in')).toContain('<div class="card plain background" data-step="6" data-fill="6">');
    expect(region(html, 'side in')).toContain('<a href="#" data-fill="6">→ Migrate it</a>');
  });

  it('puts the When at the centre, its use case named with its routes, the name it does not know said with the way to present it', () => {
    const core = region(html, 'core');
    expect(core).toContain('<div class="core-kind">Use case</div>');
    expect(core).toMatch(/<div class="core-name"><a href="#" data-command="\d+">Refund an order<\/a><\/div><div class="core-sub">Carol refunds the order "o-2"<\/div><div class="core-route">POST \/orders\/:id\/refund<\/div>/);
    expect(core).toContain('<div class="notice">Carol is not presented in this scenario</div>');
    expect(core).toContain('<a href="#" data-present="3">→ Present Carol</a>');
  });

  it('rides a status check on the wire back', () => {
    expect(html).toContain('<div class="http" id="http" data-step="4"><div class="http-code ok">200</div></div>');
  });

  it('draws an absence as one', () => {
    expect(region(html, 'side out')).toContain('<div class="card absence" data-step="5"><i class="codicon codicon-pass-filled card-done"></i><i class="codicon codicon-circle-slash card-icon"></i>');
  });

  it('says what an area shows when it has no step', () => {
    const empty = renderComposerBox({ ...VIEW, box: { ...VIEW.box, core: { ...VIEW.box.core, steps: [] }, outputs: { ...VIEW.box.outputs, steps: [] } } }, new ViewLinks(), TEXTS);
    expect(region(empty, 'core')).toContain('no When yet');
    expect(region(empty, 'side out')).toContain('<div class="empty">no Then yet</div>');
  });
});

describe('the Box once a run of the scenario was observed', () => {
  const posted: ObservedItem = { id: '0:0', family: 'api', title: 'GET /customers/me', verb: 'answers', fields: [], decisions: 1, proposals: 0 };
  const dropped: ObservedItem = { id: '3:0', family: 'db', title: 'refunds · created', verb: 'createdIn', system: { key: 'db:orders', part: 'refunds' }, fields: [], decisions: 0, proposals: 1 };
  const observed: ComposerView = {
    ...VIEW,
    steps: VIEW.steps.map((composed, index) => (index === 6 ? { ...composed, badge: { blocking: 1, proposed: 0 } } : index === 5 ? { ...composed, badge: { blocking: 0, proposed: 1 } } : composed)),
    observation: {
      placed: [
        { line: 3, fromBackground: true, items: [posted] },
        { line: 5, fromBackground: false, items: [dropped] },
      ],
      unplaced: [],
    },
  };
  const html = renderComposerBox(observed, new ViewLinks(), TEXTS);

  it('puts on the box of each Given what it posed, with its badge', () => {
    const card = shown(html, '[data-step="6"]')!.innerHTML;
    expect(card).toContain('<span class="badge blocking" title="decisions left">1</span>');
    expect(card).toContain('<div class="observed-item attached" draggable="true" data-item="0:0"');
  });

  it('shows an item on its box as a chip, its icon, its title and a link to detach it, the rest in its tooltip', () => {
    const card = shown(html, '[data-step="5"]')!.innerHTML;
    expect(card).toContain('<span class="observed-title">refunds · created</span>');
    expect(card).toContain('<button type="button" class="observed-detach" data-detach="3:0" title="Detach from this step"><i class="codicon codicon-link"></i></button>');
    expect(card).toContain('title="refunds · created · createdIn · db:orders · refunds"');
    expect(card).not.toContain('observed-system');
  });

  it('keeps a Given of the background where it is: its items show, it takes no drop', () => {
    expect(html).not.toMatch(/data-step="6"[^>]*data-drop/);
  });

  it('makes each Then of the scenario a place to drop an item, with what was dropped there', () => {
    expect(html).toContain('<div class="card absence" data-step="5" data-drop="5">');
    const card = shown(html, '[data-step="5"]')!.innerHTML;
    expect(card).toContain('data-item="3:0"');
    expect(card).toContain('<span class="badge proposed" title="proposals to confirm"></span>');
  });

  it('takes no drop on a Then before anything was observed', () => {
    expect(renderComposerBox(VIEW, new ViewLinks(), TEXTS)).not.toContain('data-drop');
  });

  it('makes the Then column a place to drop an effect no Then checks yet, to write a new one', () => {
    expect(region(html, 'side out')).toContain('<div class="new-step" data-drop-new="Then"><i class="codicon codicon-add"></i> Drop an effect here for a new Then</div>');
    expect(renderComposerBox(VIEW, new ViewLinks(), TEXTS)).not.toContain('data-drop-new');
  });

  it('carries on each item the phrase a new Then would start from', () => {
    expect(html).toContain('data-phrase="a refunds is created"');
  });

  it('makes each Given of the scenario a place to drop an item, and the Given column a place for a new one', () => {
    expect(html).toContain('<div class="card" data-step="1" data-drop="1">');
    expect(region(html, 'side in')).toContain('<div class="new-step" data-drop-new="Given"><i class="codicon codicon-add"></i> Drop an input here for a new Given</div>');
  });

  it('makes each whole column a place to drop for a new step, a step under the pointer taking it first', () => {
    expect(html).toContain('<div class="side in drop-column" data-drop-new="Given">');
    expect(html).toContain('<div class="side out drop-column" data-drop-new="Then">');
    expect(renderComposerBox(VIEW, new ViewLinks(), TEXTS)).not.toContain('drop-column');
  });

  it('keeps a Given of the Background out of the drop, the column around it no less', () => {
    expect(html).toContain('<div class="card plain background" data-step="6" data-fill="6" data-no-drop>');
  });

  it('carries on each item the phrase a new Given would start from', () => {
    expect(html).toContain('data-given-phrase="a refunds exists"');
  });
});
