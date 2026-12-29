import type { Intention } from '@semantic-cucumber/cucumber/lsp-protocol';

const SYSTEM_ICONS: Readonly<Record<string, string>> = {
  SqlDatabase: 'database',
  DocumentDatabase: 'database',
  Cache: 'zap',
  MessageBus: 'broadcast',
  Mailbox: 'mail',
  PushChannel: 'radio-tower',
  ExternalApi: 'globe',
  Browser: 'browser',
  Observable: 'eye',
};

export function systemIcon(kind: string | undefined): string {
  return (kind === undefined ? undefined : SYSTEM_ICONS[kind]) ?? 'symbol-misc';
}

export const INTENTION_CODICONS: Readonly<Record<Intention, string>> = {
  covered: 'pass-filled',
  uncovered: 'circle-large-outline',
  warning: 'warning',
  actorHuman: 'person',
  actorAnonymous: 'eye-closed',
  actorSystem: 'gear',
  actorService: 'server',
  actorCron: 'clock',
  actorConsumer: 'inbox',
  actorWebhook: 'link',
  system: 'symbol-misc',
  useCase: 'symbol-event',
  step: 'symbol-string',
  file: 'file-code',
  new: 'add',
  passed: 'pass',
  failed: 'error',
  notRun: 'circle-slash',
  unchecked: 'question',
  absence: 'circle-slash',
  plain: 'circle-outline',
  add: 'add',
  done: 'check',
  time: 'clock',
  text: 'symbol-text',
};

const ACTOR_INTENTIONS: readonly Intention[] = ['actorHuman', 'actorAnonymous', 'actorSystem', 'actorService', 'actorCron', 'actorConsumer', 'actorWebhook'];

export function actorCodicon(intention: Intention): string | undefined {
  return ACTOR_INTENTIONS.includes(intention) ? INTENTION_CODICONS[intention] : undefined;
}

const svg = (paths: string): string =>
  `<svg class="actor-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ACTOR_SVGS: Readonly<Partial<Record<Intention, string>>> = {
  actorHuman: svg('<circle cx="8" cy="5" r="2.6"/><path d="M2.8 14c.6-3 2.7-4.6 5.2-4.6s4.6 1.6 5.2 4.6"/>'),
  actorAnonymous: svg('<circle cx="8" cy="5" r="2.6" stroke-dasharray="1.6 1.4"/><path d="M2.8 14c.6-3 2.7-4.6 5.2-4.6s4.6 1.6 5.2 4.6" stroke-dasharray="1.6 1.4"/>'),
  actorSystem: svg('<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M3.6 12.4l1.3-1.3M11.1 4.9l1.3-1.3"/>'),
  actorCron: svg('<circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.4 1.6"/>'),
  actorConsumer: svg('<path d="M2 9.5 4 3h8l2 6.5V13H2z"/><path d="M2 9.5h3.5l1 1.5h3l1-1.5H14"/>'),
  actorWebhook: svg('<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.2-2.2a2.6 2.6 0 0 0-3.7-3.7l-1 1"/><path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.3 9a2.6 2.6 0 0 0 3.7 3.7l1-1"/>'),
  actorService: svg('<rect x="2.5" y="2.5" width="11" height="4.5" rx="1"/><rect x="2.5" y="9" width="11" height="4.5" rx="1"/><path d="M5 4.75h.01M5 11.25h.01"/>'),
};

const UNKNOWN_ACTOR = svg('<circle cx="8" cy="8" r="6"/><path d="M6.4 6.3a1.7 1.7 0 1 1 2.4 1.6c-.5.2-.8.6-.8 1.1v.4M8 11.4h.01"/>');

// Drawn in `currentColor` for the pages where codicons are not loaded.
export function actorSvg(intention: Intention): string {
  return ACTOR_SVGS[intention] ?? UNKNOWN_ACTOR;
}
