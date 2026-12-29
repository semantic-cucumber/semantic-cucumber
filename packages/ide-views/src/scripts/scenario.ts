import { hostBridge } from '../host-bridge';
import type { MessageToScenarioPage, ScenarioPageMessage, ScenarioView } from '../messages/scenario-messages';
import { startBox } from './box-on-page';
import { drawBox } from './box-wires';
import { byId } from './dom-element';
import { dispatchTo } from './message-dispatch';

const bridge = hostBridge<MessageToScenarioPage, ScenarioPageMessage, { readonly view: ScenarioView }>();
const dialog = byId<HTMLDialogElement>('payloads');

function openDialog(title: string, template: HTMLTemplateElement): void {
  byId('payloads-title').textContent = title;
  byId('payloads-body').replaceChildren(template.content.cloneNode(true));
  dialog.showModal();
}

function showView(view: ScenarioView): void {
  document.querySelectorAll<HTMLElement>('.switch button').forEach((button) => button.classList.toggle('on', button.dataset.view === view));
  byId('view-box').hidden = view !== 'box';
  byId('view-sequence').hidden = view !== 'sequence';
  if (view === 'box') drawBox();
  bridge.remember({ view });
}

function openPayload(payload: HTMLElement): void {
  openDialog(payload.closest('.card, .trigger')!.querySelector('.card-name')!.textContent ?? '', payload.nextElementSibling as HTMLTemplateElement);
}

function openDetail(detail: HTMLElement): void {
  const template = byId<HTMLTemplateElement>('seq-detail-' + detail.dataset.detail);
  openDialog(template.dataset.title ?? '', template);
}

function followClick(event: MouseEvent): void {
  const target = event.target as Element;
  const switcher = target.closest<HTMLElement>('.switch button');
  if (switcher !== null) return showView(switcher.dataset.view as ScenarioView);
  const payload = target.closest<HTMLElement>('[data-payload]');
  if (payload !== null) return openPayload(payload);
  const detail = target.closest<HTMLElement>('[data-detail]');
  if (detail !== null) {
    event.preventDefault();
    return openDetail(detail);
  }
  const link = target.closest<HTMLElement>('[data-command], #full');
  if (link === null) return;
  event.preventDefault();
  bridge.post(link.id === 'full' ? { type: 'openFullReport' } : { type: 'command', index: Number(link.dataset.command) });
}

startBox();
showView(bridge.restore()?.view ?? 'box');
byId('payloads-close').addEventListener('click', () => dialog.close());
document.addEventListener('click', followClick);
bridge.onMessage(dispatchTo<MessageToScenarioPage>({ show: ({ view }) => showView(view) }));
addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !dialog.open) bridge.post({ type: 'close' });
});
