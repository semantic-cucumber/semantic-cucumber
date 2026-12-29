import { afterEach, beforeEach, vi, type Mock } from 'vitest';
import type { Command, ComposedStep, ComposedTask, ComposerView, ObservedItem } from '@semantic-cucumber/cucumber/lsp-protocol';

import { renderComposerBox } from '../src/composer-box-html';
import { composerPage } from '../src/composer-page';
import type { Composed, ComposerPageMessage, ComposerTexts, MessageToComposerPage } from '../src/messages/composer-messages';
import { renderObservedBand, type ObservedTexts } from '../src/observed-html';
import { renderUseCaseModal, type UseCaseModalTexts } from '../src/use-case-modal';
import { ViewLinks } from '../src/view-links';
import { openInEditor, type PageInEditor } from './page-in-editor';
import { TEST_HOST } from './test-host';

export const texts: ComposerTexts = {
  lead: 'Each step becomes a box as you type.',
  scenario: 'Scenario',
  leftToWrite: 'Left to write',
  newScenario: 'New scenario',
  writeNow: 'Write it now',
  loading: 'Drawing the Box…',
  marks: { done: 'Done', partial: 'Left to write', fill: 'To fill', migrate: 'To migrate' },
};
export const page = composerPage(TEST_HOST, texts);

const OBSERVED_TEXTS: ObservedTexts = {
  heading: 'What the act touched',
  systemToName: 'system to name',
  allPlaced: 'Everything is placed',
  running: 'Running the scenario…',
  blocking: 'decisions left',
  proposed: 'proposals to confirm',
  served: 'answered {count} calls',
  newThen: 'Drop an effect here',
  newGiven: 'Drop an input here',
  detach: 'Detach from this step',
};

export const MODAL_TEXTS: UseCaseModalTexts = {
  question: 'Which use case does this scenario test?',
  observeUseCase: 'Observe the use case “{useCase}”?',
  observeScenario: 'Observe this scenario?',
  intro: 'The assistant runs the scenario.',
  note: 'A use case is the feature under test.',
  field: 'Use case',
  newUseCase: 'New use case',
  more: '{count} more: type to filter',
  example: 'e.g. Place an order',
  start: 'Start the observation',
  notNow: 'Not now',
  running: 'Observing the scenario',
  startingEnvironment: 'Starting the run…',
  failed: 'The observation did not go through',
  close: 'Close',
};
export const USE_CASES = [
  ...['cancelOrder', 'placeOrder', 'hideOrder', 'payOrder', 'shipOrder', 'refundOrder', 'trackOrder'].map((name) => ({ name, description: name.replace('Order', ' an order'), inDomain: true })),
  { name: 'reserveStock', description: 'reserve the stock', inDomain: false },
];
export const ASKING = renderUseCaseModal({ label: 'Run', useCases: USE_CASES }, undefined, MODAL_TEXTS);

export const SCENARIO = 'Scenario: Place an order\n  Given a customer\n  When the customer places an order\n  Then a row is created';

const DEFINE: Command<'semanticCucumber.startWizard'> = { title: 'Create its definition', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'definition', composed: { uri: 'file:///p/a.feature', text: SCENARIO, step: 1 } }] };
const PRESENT: Command<'semanticCucumber.startWizard'> = { title: 'Present the customer', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'presentation', composed: { uri: 'file:///p/a.feature', text: SCENARIO, step: 1 } }] };
const REVEAL: Command<'semanticCucumber.reveal'> = { title: '', command: 'semanticCucumber.reveal', arguments: [{ location: { uri: 'file:///p/steps.ts', range: { start: { line: 4, character: 0 }, end: { line: 4, character: 0 } } } }] };
const ROW: ObservedItem = { id: 'row-1', family: 'db', title: 'row · created', verb: 'createdIn', fields: [], decisions: 0, proposals: 0 };

const step = (fields: Pick<ComposedStep, 'line' | 'keyword' | 'text'> & Partial<ComposedStep>): ComposedStep => ({ fromBackground: false, state: 'semantic', absence: false, type: 'State set up', systems: [], ...fields });

const VIEW: ComposerView = {
  title: 'Place an order',
  steps: [
    step({ line: 1, keyword: 'Given', text: 'a customer', mark: 'done', fill: DEFINE, warning: 'The customer is not presented', present: PRESENT }),
    step({ line: 2, keyword: 'When', text: 'the customer places an order', mark: 'fill', useCase: { name: { text: 'Place an order', link: REVEAL }, routes: [] } }),
    step({ line: 3, keyword: 'Then', text: 'a row is created', mark: 'partial' }),
    step({ line: 0, keyword: 'Given', text: 'the shop is open', fromBackground: true }),
  ],
  box: {
    hint: 'Click a dashed box to fill it.',
    triggers: { heading: 'Actors', steps: [], empty: 'no actor yet' },
    inputs: { heading: 'Given', steps: [0, 3], empty: 'no Given yet' },
    core: { heading: 'Use case', steps: [1], empty: 'no When yet' },
    outputs: { heading: 'Then', steps: [2], empty: 'no Then yet' },
    statuses: [],
  },
  observation: { placed: [{ line: 3, fromBackground: false, items: [ROW] }], unplaced: [] },
  tasks: [],
  write: 'Write into the feature',
};

export const OFFERED = renderObservedBand({ observe: { label: 'Run' } }, OBSERVED_TEXTS, false);

const COMPOSED: Composed = {
  title: VIEW.title,
  html: renderComposerBox(VIEW, new ViewLinks(), OBSERVED_TEXTS),
  observed: renderObservedBand(VIEW, OBSERVED_TEXTS, false),
  useCaseModal: '',
  steps: VIEW.steps,
  tasks: VIEW.tasks,
  write: VIEW.write,
};

export const taskOf = (text: string, step: number): ComposedTask => ({ text, step, command: DEFINE });

export let editor: PageInEditor<MessageToComposerPage, ComposerPageMessage>;

export function openComposer(): void {
  editor = openInEditor(page);
}
export const byId = <Element extends HTMLElement>(id: string) => document.getElementById(id) as Element;
export const sent = (type: ComposerPageMessage['type']) => editor.posted.filter((message) => message.type === type);
export const composed = (more: Partial<Composed> = {}) => editor.send({ type: 'composed', ...COMPOSED, ...more });
export const opened = (more: Partial<Composed> = {}) => {
  openComposer();
  editor.send({ type: 'scenario', text: SCENARIO });
  composed(more);
};
export const click = (selector: string) => document.querySelector<HTMLElement>(selector)!.click();
export const press = (target: Element, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
export const drag = (type: string, target: Element): { readonly event: Event; readonly dataTransfer: { readonly setData: Mock; readonly effectAllowed: string } } => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
  target.dispatchEvent(event);
  return { event, dataTransfer };
};
export const field = () => byId<HTMLInputElement>('new-use-case');
export const shownUseCases = () => [...document.querySelectorAll<HTMLElement>('[data-use-case]')].filter((option) => !option.hidden).map((option) => option.dataset.useCase);

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
