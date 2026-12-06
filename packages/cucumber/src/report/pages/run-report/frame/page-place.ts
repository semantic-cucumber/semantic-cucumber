interface PlacedProject {
  readonly id: string;
  readonly current?: boolean;
}

/** The path of a served page, the project it shows written in it: `/projects/<id>/<the rest>`. */
function canonicalProjectPath(id: string, pathname: string): string {
  const rest = pathname.startsWith('/projects/') ? pathname.split('/').slice(3).join('/') : pathname.replace(/^\/+/, '');
  return `/projects/${encodeURIComponent(id)}/${rest}`;
}

/**
 * Reloaded or shared, a served report keeps its project in its path, the server answering `/` for the current one too:
 * the path to write, or null when the page keeps its own (a file, a single project, a report of several services).
 */
export function projectPathToKeep(services: readonly unknown[], projects: readonly PlacedProject[], served: boolean, pathname: string): string | null {
  if (services.length > 1 || projects.length <= 1 || !served) return null;
  const current = projects.find((project) => project.current);
  if (current === undefined) return null;
  const canonical = canonicalProjectPath(current.id, pathname);
  return canonical === pathname ? null : canonical;
}

/**
 * Served, the mark leads to the project's home page; a file has none to lead to, so it stays inert. Exported for Pages,
 * it leads to the site's home, the application's, two folders up from `projects/<id>/`.
 */
export function brandHrefOf(pathname: string, place: { readonly served: boolean; readonly site: boolean }, services: readonly unknown[]): string | null {
  const project = /^\/projects\/([^/]+)\//.exec(pathname);
  if (project && place.served) return `/projects/${project[1]}/home`;
  if (place.site && services.length === 0) return '../../';
  return null;
}
