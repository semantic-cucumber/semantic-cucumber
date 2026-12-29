import { CONTROL_ROUTE } from './control-route';
import type { Right } from './server-access';

/** Read by anyone, these would show what a run prints: the secrets its environment writes in clear. */
const READ_WITH_A_RIGHT = [/\/run-stream$/, new RegExp(`^${CONTROL_ROUTE}/run-log/`), new RegExp(`^${CONTROL_ROUTE}/history-backfill/`)];

/** They change nothing: a page read without a right still follows its server and compares two points of its history. */
const ASKED_WITHOUT_A_RIGHT = [`${CONTROL_ROUTE}/presence`, `${CONTROL_ROUTE}/page-key`];
const ASKED_ABOUT_A_HISTORY = new RegExp(`^${CONTROL_ROUTE}/history-changes/[^/]+$`);

/** What the buttons of a page ask for. */
const ACTIONS_OF_A_PAGE = [
  /^\/settings$/,
  /^(?:\/projects\/[^/]+)?\/(?:run|stop)$/,
  new RegExp(`^${CONTROL_ROUTE}/(?:sequence-trace|domain-tags|history-backfill)/[^/]+$`),
  new RegExp(`^${CONTROL_ROUTE}/applications(?:/refused)?$`),
  new RegExp(`^${CONTROL_ROUTE}/hub(?:/(?:publish|fetch|news|guide|wire|diagnose))?$`),
  new RegExp(`^${CONTROL_ROUTE}/projects/(?:forget|remember)$`),
];

/**
 * The right a request needs, none for a reading. An action no list names asks for the command's: a route added and
 * forgotten here is closed to the pages, never open to everyone.
 */
export function requiredRight(route: string, method: string): Right | undefined {
  if (method === 'GET' || method === 'HEAD') return READ_WITH_A_RIGHT.some((read) => read.test(route)) ? 'page' : undefined;
  if (method !== 'POST') return 'command';
  if (ASKED_WITHOUT_A_RIGHT.includes(route) || ASKED_ABOUT_A_HISTORY.test(route)) return undefined;
  return ACTIONS_OF_A_PAGE.some((action) => action.test(route)) ? 'page' : 'command';
}

export function grants(held: Right | undefined, required: Right | undefined): boolean {
  return required === undefined || held === 'command' || held === required;
}
