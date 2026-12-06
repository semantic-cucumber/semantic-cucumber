import fs from 'node:fs';
import path from 'node:path';
import type { Locale, MessageKey, Translate } from '../../i18n';
import { ProjectStore } from '../../workspace/history/project-store';
import { RunRepository } from '../../workspace/history/run-repository';
import { branchRunAddressOf } from '../../workspace/history/branches/run-address';
import type { HubDescriptor } from '../../workspace/sharing/hub-descriptor';
import { SITE_FOLDER } from '../../workspace/sharing/ci/pages-pipeline';
import { servedApartFiles } from '../../report/shell/served/served-apart';
import { STATIC_SITE_MARK, withPageMark } from '../../report/shell/served/served-page';
import { ProjectHub } from './project-hub';

export interface SiteSurroundings {
  readonly version: string;
  readonly translate: Translate<MessageKey>;
  readonly locale: Locale;
}

/** A page of the server, and the file it is written to below the site's folder. */
interface SitePage {
  readonly route: string;
  readonly file: string;
}

/**
 * The pages of a repository of results, exported for Pages: what the server would show of the
 * repository's store alone — the application's home, its Box view, each service's last report —, written as files
 * under `public/`. A server over the clone renders them: the pages are the server's, not a copy to keep in step.
 * Their present is the repository's last run, not the moment of the export: read days later, a page published
 * "two minutes" after a run would still say so — and the same data rendered twice gives the same pages.
 */
export function writeHubSite(clone: string, descriptor: HubDescriptor, surroundings: SiteSurroundings): void {
  const store = new ProjectStore(clone);
  const server = new ProjectHub(
    {
      version: surroundings.version,
      registered: () => [],
      settings: () => ({ file: '', port: 0 }),
      translate: surroundings.translate,
      locale: () => surroundings.locale,
      runnerOf: () => {
        throw new Error('A page exported for Pages runs nothing.');
      },
      store,
    },
    () => momentOf(store).getTime(),
  );
  const site = path.join(clone, SITE_FOLDER);
  fs.rmSync(site, { recursive: true, force: true });
  const pages = sitePagesOf(descriptor, store, server);
  const files = filesOfRoutes(pages);
  for (const page of pages) {
    const rendered = server.render(page.route);
    writeFile(path.join(site, page.file), page.file.endsWith('.html') ? asStaticPage(rendered, page.route, files) : rendered);
  }
  for (const apart of servedApartFiles(surroundings.locale)) writeFile(path.join(site, apart.address.slice(1)), apart.body);
  writeFile(path.join(site, 'index.html'), redirectTo(homeOf(descriptor, store)));
}

/** The application's home and Box view, or none for a project alone; every project of the store that kept a run. */
function sitePagesOf(descriptor: HubDescriptor, store: ProjectStore, server: ProjectHub): SitePage[] {
  const projects = store
    .projects()
    .filter((project) => RunRepository.stored(project, store).kept() !== undefined)
    .flatMap((project) => {
      const route = `/projects/${encodeURIComponent(project.id)}/`;
      const branchRuns = RunRepository.stored(project, store)
        .keptBranchStacks()
        .map(({ track, stack }) => branchRunAddressOf(`${route}execution`, track, stack))
        .map((address) => ({ route: address, file: `${address.slice(1)}.html` }));
      return [
        { route, file: `projects/${project.id}/index.html` },
        { route: `${route}home`, file: `projects/${project.id}/home.html` },
        ...branchRuns,
      ];
    });
  if (descriptor.kind === 'project') return projects;
  const base = `/applications/${encodeURIComponent(descriptor.name)}/`;
  const folder = `applications/${descriptor.name}/`;
  const box = server.boxPages(descriptor.name).map((rest) => ({ route: `${base}${rest}`, file: `${folder}${rest}${rest.startsWith('model/') ? '' : '.html'}` }));
  return [{ route: base, file: `${folder}index.html` }, ...box, ...projects];
}

/**
 * The file each address of the site was written to, where it is not a folder's index: a static host finds `home.html`,
 * never `home`. A project's execution is its report, the page its home leads to.
 */
function filesOfRoutes(pages: readonly SitePage[]): ReadonlyMap<string, string> {
  const files = new Map(pages.filter((page) => !page.route.endsWith('/')).map((page) => [page.route, page.file]));
  for (const page of pages) if (/^\/projects\/[^/]+\/$/.test(page.route)) files.set(`${page.route}execution`, page.file);
  return files;
}

/** The last moment the repository's data knows: its most recent run. */
function momentOf(store: ProjectStore): Date {
  const runs = store.projects().flatMap((project) => {
    const latest = RunRepository.stored(project, store).kept();
    return latest?.at === undefined ? [] : [latest.at.getTime()];
  });
  return new Date(runs.length === 0 ? 0 : Math.max(...runs));
}

/** Where the site opens: the application's home, or the project's report. */
function homeOf(descriptor: HubDescriptor, store: ProjectStore): string {
  if (descriptor.kind === 'application') return `applications/${encodeURIComponent(descriptor.name)}/`;
  const project = store.projects().find((candidate) => candidate.name === descriptor.name);
  return `projects/${encodeURIComponent(project?.id ?? descriptor.name)}/`;
}

/**
 * A page of the server made to live under any path: Pages serves the site below the repository's (`/team/shop-semantic/`),
 * where the server's `/projects/…` would lead out of it. The mark silences what talks to a server.
 */
export function asStaticPage(html: string, route: string, files: ReadonlyMap<string, string> = new Map()): string {
  const up = '../'.repeat(route.split('/').length - 2) || './';
  const relative = html.replace(/(\s(?:href|src)=")\/(?!\/)([^"]*)"/g, (_, attribute: string, address: string) => `${attribute}${up}${files.get(`/${address}`) ?? address}"`);
  return withPageMark(relative, STATIC_SITE_MARK);
}

function redirectTo(address: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${address}"><title>semantic-cucumber</title></head><body><a href="${address}">${address}</a></body></html>\n`;
}

function writeFile(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
