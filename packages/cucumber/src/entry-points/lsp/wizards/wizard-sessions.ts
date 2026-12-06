import type { WizardLabels, WizardMove, WizardResult, WizardState } from '../protocol';
import { drawnStep, moveThrough, walkRecap, type Wizard, type WizardAnswers } from './wizard-walk';

export class UnknownWizardSession extends Error {
  constructor() {
    super('No assistant is open under this session: start it again.');
  }
}

export class UnfinishedWizard extends Error {
  constructor() {
    super('The assistant still has a question to answer.');
  }
}

interface OpenWizard {
  readonly wizard: Wizard;
  answers: WizardAnswers;
}

/** The assistants open in the editor, each walked from the answers its client sent. */
export class WizardSessions {
  private readonly open = new Map<string, OpenWizard>();
  private opened = 0;

  /** @param labels The words around the questions, in the language the client asks at the time. */
  constructor(private readonly labels: () => WizardLabels) {}

  /** @param answers Questions the client already answered, after those the assistant knows itself. */
  start(wizard: Wizard, answers: WizardAnswers = []): WizardState {
    this.opened += 1;
    const session = `wizard-${this.opened}`;
    this.open.set(session, { wizard, answers: [...(wizard.answered ?? []), ...answers] });
    return this.stateOf(session);
  }

  move(session: string, move: WizardMove): WizardState {
    const found = this.found(session);
    found.answers = moveThrough(found.answers, move);
    return this.stateOf(session);
  }

  /** @param preview Whether to give back the preview the value would write, while it is typed. */
  check(session: string, step: string, value: string, preview?: true): { readonly ok: boolean; readonly message?: string; readonly preview?: WizardState['preview'] } {
    const { wizard, answers } = this.found(session);
    const checked = wizard.check(step, value);
    if (preview !== true) return checked;
    const tentative = wizard.walk(answers, [step, value]).preview;
    return tentative === undefined ? checked : { ...checked, preview: tentative };
  }

  /** What finishing does; the session closes with it. */
  finish(session: string): WizardResult {
    const { wizard, answers } = this.found(session);
    const result = wizard.walk(answers).result;
    if (result === undefined) throw new UnfinishedWizard();
    this.open.delete(session);
    return result;
  }

  private stateOf(session: string): WizardState {
    const { wizard, answers } = this.found(session);
    const walk = wizard.walk(answers);
    return {
      session,
      title: wizard.title,
      subject: wizard.subject,
      recap: walkRecap(walk.trail, walk.current),
      answered: walk.trail.length,
      ...(walk.current === undefined ? {} : { step: drawnStep(walk.current) }),
      ...(walk.preview === undefined ? {} : { preview: walk.preview }),
      ...(walk.warnings === undefined ? {} : { warnings: walk.warnings }),
      ...(walk.summary === undefined ? {} : { summary: walk.summary }),
      ...(walk.files === undefined ? {} : { files: walk.files }),
      finished: walk.result !== undefined,
      labels: this.labels(),
    };
  }

  private found(session: string): OpenWizard {
    const found = this.open.get(session);
    if (found === undefined) throw new UnknownWizardSession();
    return found;
  }
}
