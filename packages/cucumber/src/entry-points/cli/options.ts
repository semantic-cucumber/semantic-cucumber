import fs from 'node:fs';
import path from 'node:path';
import type { MessageKey, Translate } from '../../i18n';
import { loadRunConfig } from '../../configuration/project/run-config';
import { httpRoutesFrom, routeSourceNotice, routesAreLookedFor, routesSourceOf } from '../../model/facts/project/route-inventory';
import type { FacetPage } from '../../model/judgements/project/front-facet';
import { buildsAFront } from '../../model/judgements/project/front-project';
import type { RouteReading } from '../../model/judgements/project/route-reading';
import { shownPath } from '../../configuration/project/shown-path';
import { resolveIntegrationBase } from '../../configuration/project/integration-base';
import type { Console } from './console';
import { EXIT_CODE, type ExitCode } from './exit-code';
import type { ProjectSources, RouteOptions } from './command-line/project-options';

/**
 * A file the shell names, resolved from the current directory like any CLI's — not from `--root`, which
 * left a relative `--out` under a folder that may not exist. Its folder is created.
 */
export function writeOutput(out: string, content: string): string {
  const destination = path.resolve(out);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, content);
  return destination;
}

/** The folder `run` plays: the one every analysis reads, so that none counts a former suite lying beside it. */
export function integrationRootOf(sources: Pick<ProjectSources, 'root' | 'rootGiven'>): string {
  return resolveIntegrationBase(sources.rootGiven ? sources.root : (loadRunConfig(process.cwd()).root ?? sources.root));
}

type FrontReading = { readonly pages?: readonly FacetPage[]; readonly infraShape?: 'front' | 'back' };

// Every command, the end of a run and the served page read the routes here: decided elsewhere, the report and the
// console told a front two different things.
export function httpRoutesInput(
  sources: Pick<ProjectSources, 'root'>,
  routes: RouteOptions,
  notice: (source: string) => void,
  analysis: FrontReading,
  cwd: string = process.cwd(),
): RouteReading | undefined {
  const config = loadRunConfig(cwd);
  const front = buildsAFront(analysis.pages ?? [], analysis.infraShape);
  if (!routesAreLookedFor({ front, declared: routes.httpRoutes !== undefined || config.httpRoutes !== undefined })) return { unsought: true };
  const source = routesSourceOf(cwd, sources.root, routes.httpRoutes);
  notice(source);
  return httpRoutesFrom(source, routes.httpExclude, config.domainTags);
}

const announcedRouteSources = new Set<string>();

/** Said once a process: a run that builds its model twice must not say it twice. */
export function routesNotice(console: Console, translate: Translate<MessageKey>): (source: string) => void {
  return (source) => {
    if (announcedRouteSources.has(source)) return;
    announcedRouteSources.add(source);
    console.err(routeSourceNotice(source, shownPath(source), translate));
  };
}

/** Why a page or a model cannot be written, said, and the code it ends with. A usual run file may be missing: no one named it. */
export function refusalToRead(
  asked: { readonly command: string; readonly sources: Pick<ProjectSources, 'root' | 'features'>; readonly fromRun: string | undefined },
  analysis: { readonly featureFiles: number },
  console: Console,
  translate: Translate<MessageKey>,
): ExitCode | undefined {
  if (analysis.featureFiles === 0) {
    console.err(nothingAnalysed(asked.command, asked.sources, translate));
    return EXIT_CODE.nothingToTest;
  }
  if (asked.fromRun !== undefined && !fs.existsSync(path.resolve(asked.fromRun))) {
    console.err(translate('cli.fileNotFound', { path: path.resolve(asked.fromRun) }));
    return EXIT_CODE.refused;
  }
  return undefined;
}

/** Nothing analysed, and how to point the command that was run at the scenarios — not `check` for every one. */
export function nothingAnalysed(command: string, sources: Pick<ProjectSources, 'root' | 'features'>, translate: Translate<MessageKey>): string {
  const where =
    sources.features === undefined
      ? translate('nothing.from', { root: sources.root })
      : translate('nothing.in', { features: sources.features });

  return [where, '', translate('nothing.hint'), '', translate('nothing.command', { command })].join('\n');
}
