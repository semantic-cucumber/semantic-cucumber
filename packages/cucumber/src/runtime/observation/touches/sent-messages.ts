import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { type SentToService } from '@semantic-cucumber/system';
import { SENT_TO_SERVICE_CHANNEL } from '@semantic-cucumber/system/internal';
import { identityOf, type ScenarioIdentity } from '../../../vocabulary/scenario-identity';
import type { ScenarioHookParameter, StepHookParameter } from '../install';
import { phaseOf } from '../step-place';
import type { StepPhase, SentMessage } from '../../../model/facts/run/observed-run';

export function listenToSentMessages(listener: (sent: SentToService) => void): () => void {
  const onSent = (message: unknown): void => listener(message as SentToService);
  subscribe(SENT_TO_SERVICE_CHANNEL, onSent);
  return () => unsubscribe(SENT_TO_SERVICE_CHANNEL, onSent);
}

/** The id a sent message joins its emitter by; none for a bus payload without a root `type`, never guessed. */
export function sentIdOf(sent: SentToService): string | undefined {
  if (sent.kind === 'push') return sent.subject;
  const payload = typeof sent.payload === 'string' ? parsedJson(sent.payload) : sent.payload;
  const type = typeof payload === 'object' && payload !== null ? (payload as { type?: unknown }).type : undefined;
  return typeof type === 'string' && type !== '' ? type : undefined;
}

function payloadOf(sent: SentToService): string | undefined {
  const carried = sent.kind === 'push' ? sent.body : sent.payload;
  if (carried === undefined) return undefined;
  return typeof carried === 'string' ? carried : JSON.stringify(carried);
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** What the steps of a scenario sent, each once per id, kind, step and payload. */
export class SentMessageRecorder {
  private step: StepPhase | undefined;
  private sent = new Map<string, SentMessage>();

  /** The step running now, from the keyword Cucumber resolved. */
  during(type: string | undefined): void {
    this.step = phaseOf(type, this.step);
  }

  accept(sent: SentToService): void {
    const id = sentIdOf(sent);
    if (id === undefined) return;
    const payload = payloadOf(sent);
    const message: SentMessage = { id, kind: sent.kind, step: this.step ?? 'given', ...(payload === undefined ? {} : { payload }) };
    this.sent.set(sentKeyOf(message), message);
  }

  /** The scenario's messages, and a fresh start for the next one. */
  take(): SentMessage[] {
    const taken = [...this.sent.values()];
    this.sent.clear();
    this.step = undefined;
    return taken;
  }
}

/** A step hook's parameter: Cucumber gives the scenario with the step. */
type StepOfScenario = StepHookParameter & ScenarioHookParameter;

export interface SentMessageCaptureDependencies {
  readonly recorder: SentMessageRecorder;
  readonly beforeStep: (handler: (parameter: StepOfScenario) => void | Promise<void>) => void;
  readonly afterStep: (handler: (parameter: StepOfScenario) => void | Promise<void>) => void;
  readonly record: (scenario: ScenarioIdentity, sent: readonly SentMessage[]) => void;
}

/** Step hooks, as for the calls to the application: an `After` would count as a step of every scenario. */
export function installSentMessageCapture(deps: SentMessageCaptureDependencies): void {
  deps.beforeStep((parameter) => deps.recorder.during(parameter.pickleStep?.type));
  deps.afterStep((parameter) => {
    const sent = deps.recorder.take();
    if (sent.length > 0) deps.record(identityOf(parameter), sent);
  });
}

/** A send told once: the same message sent twice by a step is one send. */
export function sentKeyOf(message: SentMessage): string {
  return `${message.id}|${message.kind}|${message.step}|${message.payload ?? ''}`;
}
