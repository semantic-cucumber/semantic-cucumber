import fs from 'node:fs';
import type { MessageKey, Translate } from '../../i18n';
import { hashedProjectId, type ProjectChoice } from './applications/project-choices';
import { escapeHtml } from '../../support/html-escape';

const PROJECTS_ROUTE = '/projects/';

export type ProjectRoute =
  | { readonly kind: 'current'; readonly route: string }
  | { readonly kind: 'other'; readonly report: string; readonly choice: ProjectChoice }
  | { readonly kind: 'noReport'; readonly choice: ProjectChoice }
  | { readonly kind: 'unknown'; readonly id: string };

/** What `/projects/<id>/…` designates; undefined for a route outside it. */
export function resolveProjectRoute(route: string, choices: readonly ProjectChoice[]): ProjectRoute | undefined {
  if (!route.startsWith(PROJECTS_ROUTE)) return undefined;
  const [segment = '', ...rest] = route.slice(PROJECTS_ROUTE.length).split('/');
  const id = decodeURIComponent(segment);
  const choice = choices.find((candidate) => candidate.id === id || hashedProjectId(candidate) === id);
  if (choice === undefined) return { kind: 'unknown', id };
  if (choice.current) return { kind: 'current', route: `/${rest.join('/')}` };
  return choice.report === undefined ? { kind: 'noReport', choice } : { kind: 'other', report: choice.report, choice };
}

/**
 * The served report's pages, under `/projects/<id>/` too: the current project's live views, another one's report of
 * its run of reference when `reportOf` tells it — the file its last run wrote, a partial run may have overwritten —,
 * else that file. `/projects/<id>/` itself is the report of the project whichever it is — for the current one,
 * the route `reportRoute` names (its last execution, or its analysis) — never the server's home page: the same
 * menu must lead to the same kind of page. The other routes are left as they were.
 */
export function withProjectRoutes(
  render: (route: string) => string,
  choices: () => readonly ProjectChoice[],
  translate: Translate<MessageKey>,
  reportRoute: () => string = () => '/',
  reportOf: (choice: ProjectChoice) => string | undefined = () => undefined,
): (route: string) => string {
  return (route) => {
    const resolved = resolveProjectRoute(route, choices());
    if (resolved === undefined) return render(route);
    if (resolved.kind === 'current') return render(resolved.route === '/' ? reportRoute() : resolved.route);
    if (resolved.kind === 'other') return reportOf(resolved.choice) ?? fs.readFileSync(resolved.report, 'utf8');
    const message =
      resolved.kind === 'unknown'
        ? translate('projects.unknown', { target: resolved.id })
        : translate('projects.noReport', { name: resolved.choice.name, path: resolved.choice.path });
    return `<!doctype html><meta charset="utf-8"><p>${escapeHtml(message)}</p>`;
  };
}

