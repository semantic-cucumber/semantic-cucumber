import type { RunEnd, RunEvent, RunStep } from '../../messages/composer-messages';
import { icon } from '../codicon';
import { byId, element, findById } from '../dom-element';

const RUN_STEP_CODICONS: Readonly<Record<string, string>> = { running: 'loading codicon-modifier-spin', passed: 'pass-filled', failed: 'error', skipped: 'circle-slash' };
const MELTING_MILLISECONDS = 620;
const ARRIVED_MILLISECONDS = 900;

function stepRow(steps: HTMLElement, index: number): HTMLElement {
  const found = steps.querySelector<HTMLElement>('[data-run-step="' + index + '"]');
  if (found !== null) return found;
  const row = element('li', { 'data-run-step': String(index) });
  steps.append(row);
  return row;
}

function stepText(step: RunStep): HTMLElement {
  return element('span', { class: 'run-step-text' }, step.text, step.message === undefined ? undefined : element('span', { class: 'run-step-message' }, step.message));
}

export class ObservationRun {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly modal: HTMLElement,
    private readonly observed: HTMLElement,
    private readonly close: () => void,
  ) {}

  isRunning(): boolean {
    return this.timer !== undefined;
  }

  show(): void {
    if (findById('run-view') === null) return;
    byId('ask-view').hidden = true;
    byId('run-view').hidden = false;
    byId('run-steps').replaceChildren();
    byId('run-failure').hidden = true;
    byId('run-close').hidden = true;
    this.modal.hidden = false;
    this.startClock();
  }

  follow(event: RunEvent): void {
    if (findById('run-view') === null) return;
    if (event.kind === 'environment') byId('run-environment').textContent = event.message;
    if (event.kind === 'step') this.showStep(event);
  }

  end(end: RunEnd): void {
    clearInterval(this.timer);
    this.timer = undefined;
    if (findById('run-view') === null || this.modal.hidden) return;
    if (end.ok) this.meltIntoBand();
    else this.showFailure(end);
  }

  private startClock(): void {
    const started = Date.now();
    clearInterval(this.timer);
    const tick = () => (byId('run-elapsed').textContent = Math.round((Date.now() - started) / 1000) + ' s');
    tick();
    this.timer = setInterval(tick, 1000);
  }

  private showStep(step: RunStep): void {
    const row = stepRow(byId('run-steps'), step.index);
    row.className = step.status;
    const time = element('span', { class: 'run-step-time' }, step.durationMs === undefined ? '' : (step.durationMs / 1000).toFixed(1) + ' s');
    row.replaceChildren(icon(RUN_STEP_CODICONS[step.status] ?? 'circle-large-outline'), stepText(step), time);
    row.scrollIntoView({ block: 'nearest' });
  }

  private showFailure(end: RunEnd): void {
    const details = end.details ?? [];
    byId('run-cause').textContent = end.cause ?? '';
    byId('run-action').textContent = end.action ?? '';
    byId('run-details').textContent = details.join('\n');
    byId('run-details').hidden = details.length === 0;
    byId('run-failure').hidden = false;
    byId('run-close').hidden = false;
  }

  private meltIntoBand(): void {
    const card = this.modal.querySelector<HTMLElement>('.modal-card')!;
    const from = card.getBoundingClientRect();
    const to = this.observed.getBoundingClientRect();
    const shift = 'translate(' + (to.left + to.width / 2 - (from.left + from.width / 2)) + 'px, ' + (to.top + to.height / 2 - (from.top + from.height / 2)) + 'px)';
    card.classList.add('melting');
    this.modal.classList.add('melting');
    card.style.transform = shift + ' scale(' + Math.max(0.05, to.width / from.width) + ', 0.05)';
    card.style.opacity = '0';
    setTimeout(() => this.landInBand(card), MELTING_MILLISECONDS);
  }

  private landInBand(card: HTMLElement): void {
    this.close();
    card.classList.remove('melting');
    this.modal.classList.remove('melting');
    card.style.transform = '';
    card.style.opacity = '';
    this.observed.classList.add('arrived');
    setTimeout(() => this.observed.classList.remove('arrived'), ARRIVED_MILLISECONDS);
  }
}
