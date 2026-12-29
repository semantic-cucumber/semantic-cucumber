import type { ComposerPageMessage, RunEnd, RunEvent } from '../../messages/composer-messages';
import { byId, findById } from '../dom-element';
import { ObservationRun } from './observation-run';
import { UseCaseCombobox } from './use-case-combobox';

// The use case is asked first while the When plays none: the run is the feature under test, not the scenario.
export class UseCaseDialog {
  private readonly run: ObservationRun;
  private useCases: UseCaseCombobox | undefined;
  private askedFor: string | undefined;

  constructor(
    private readonly modal: HTMLElement,
    observed: HTMLElement,
    private readonly post: (message: ComposerPageMessage) => void,
  ) {
    this.run = new ObservationRun(modal, observed, () => this.close());
    modal.addEventListener('click', (event) => this.followClick(event.target as Element));
    modal.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      this.close();
    });
  }

  isOffered(): boolean {
    return this.modal.innerHTML !== '';
  }

  // Opened by itself the first time a scenario is offered to be observed: the button of the band opens it again.
  offer(html: string, title: string): void {
    if (this.modal.hidden) this.fill(html);
    if (html === '' || this.askedFor === title) return;
    this.askedFor = title;
    this.open();
  }

  open(): void {
    byId('ask-view').hidden = false;
    byId('run-view').hidden = true;
    this.useCases?.reset();
    this.modal.hidden = false;
  }

  showRun(): void {
    this.run.show();
  }

  followRun(event: RunEvent): void {
    this.run.follow(event);
  }

  endRun(end: RunEnd): void {
    this.run.end(end);
  }

  private fill(html: string): void {
    this.modal.innerHTML = html;
    const start = findById<HTMLButtonElement>('start-observation');
    const asked = start !== null && findById('new-use-case') !== null;
    this.useCases = asked ? new UseCaseCombobox({ changed: (answered) => (start.disabled = !answered), submitted: () => start.click() }) : undefined;
  }

  private close(): void {
    this.modal.hidden = true;
  }

  private followClick(target: Element): void {
    const veil = target === this.modal && !this.run.isRunning();
    if (veil || target.closest('#not-now, #run-close') !== null) this.close();
    if (target.closest('#start-observation') !== null) this.startObservation();
  }

  private startObservation(): void {
    this.run.show();
    this.post(this.useCases === undefined ? { type: 'observe' } : { type: 'observe', useCase: this.useCases.answer() });
  }
}
