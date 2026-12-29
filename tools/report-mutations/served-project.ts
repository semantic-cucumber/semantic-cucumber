/// <reference path="../../packages/cucumber/src/report/pages/run-report/document/css.d.ts" />
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';

import { CATALOGS, createTranslator } from '../../packages/cucumber/src/i18n';
import type { CrossingChain } from '../../packages/cucumber/src/model/judgements/application/crossing-scenarios';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { runForegroundServer } from '../../packages/cucumber/src/entry-points/server/foreground-server';
import { launchOf } from '../../packages/cucumber/src/workspace/registry/project-launch';
import { ProjectStore } from '../../packages/cucumber/src/workspace/history/project-store';
import type { MapSectionView } from '../../packages/cucumber/src/report/pages/application/map/MapSection';
import type { MapFacts } from '../../packages/cucumber/src/report/pages/application/map/gestures/map-facts';
import { mapDataTranslated } from '../../packages/cucumber/src/report/pages/application/map/map-texts';
import { translatorOf, type Translate as PageTranslate } from '../../packages/cucumber/src/report/shell/start/page-context';
import { childText, drawnElements, embeddedJson } from './page-markup';

/**
 * The project of a play as the report server shows it: the server analyses on its own and answers the
 * pages and the data a reader's browser asks for, which the model the command line froze does not say.
 */
export interface ServedProject {
  /** The answer at an address of the server: `/projects/<id>/execution`, `/applications/<name>/model/0`. */
  fetch(route: string): Promise<Response>;
  /** The full address of a page of the project, to open in a browser: `execution`, `home`. */
  pageAddress(page: string): string;
  /** The model the server's report of the last run embeds: the analysis it made of the project, joined to the run. */
  executionModel(): Promise<ReportModel>;
  /** The project's home, as the server draws it: its last run and its gauges. */
  homePage(): Promise<string>;
  close(): void;
}

/** A played service: its folder, and the reports of the run the server reads as its last. */
export interface PlayedProject {
  readonly service: string;
  readonly reports: string;
  /** Its run played part of the suite, as the registry keeps a run narrowed by hand when the project had none. */
  readonly partialRun?: true;
}

/** Several played services on one server: an application, its map and its Box, joined as a reader sees them. */
export interface ServedApplication {
  fetch(route: string): Promise<Response>;
  /** The chains the Box of an application lists, as its page embeds them. */
  boxChains(application: string): Promise<readonly CrossingChain[]>;
  close(): void;
}

/** The server raised on the service's folder, as `run` confides it, its last run being the play's reports. */
/** `store`: the history its home reads, joined from the runs' own stores as a repository of results joins them. */
export async function serveProject(service: string, reports: string, store?: string): Promise<ServedProject> {
  const { base, server, ids } = await raiseServer([{ service, reports }], store);
  const id = ids[0]!;
  const fetchRoute = (route: string) => fetch(new URL(route, base));
  return {
    fetch: fetchRoute,
    pageAddress: (page) => new URL(`/projects/${encodeURIComponent(id)}/${page}`, base).href,
    async executionModel() {
      return modelOfPage(await (await fetchRoute(`/projects/${encodeURIComponent(id)}/execution`)).text());
    },
    async homePage() {
      return (await fetchRoute(`/projects/${encodeURIComponent(id)}/home`)).text();
    },
    close: () => closeServer(server),
  };
}

/** The played services raised together, each the project its own folder declares, its application included. */
export async function serveApplication(projects: readonly PlayedProject[]): Promise<ServedApplication> {
  const { base, server } = await raiseServer(projects);
  const fetchRoute = (route: string) => fetch(new URL(route, base));
  return {
    fetch: fetchRoute,
    async boxChains(application) {
      return boxChainsOfPage(await (await fetchRoute(`/applications/${encodeURIComponent(application)}/`)).text());
    },
    close: () => closeServer(server),
  };
}

async function raiseServer(projects: readonly PlayedProject[], store?: string): Promise<{ readonly base: string; readonly server: Server; readonly ids: readonly string[] }> {
  // The pages speak the user's language otherwise, read from their own settings: the readers of a test read English.
  process.env['SEMANTIC_CUCUMBER_LOCALE'] = 'en';
  const launches = projects.map(({ service, reports, partialRun }) => ({ launch: launchOf(service, { root: '.', rootGiven: false, reports }), partialRun }));
  let started: { readonly server: Server; readonly ids: readonly string[] } | undefined;
  const base = await new Promise<string>((resolve) => {
    const { server, hub } = runForegroundServer({
      port: 0,
      // Outside the developer's own state: their commands would find this server.
      accessFile: (port) => path.join(os.tmpdir(), `report-mutations-server-${port}.json`),
      hub: {
        version: 'report-mutations',
        ...(store === undefined ? {} : { store: new ProjectStore(store) }),
        // The developer's registry stays out: the server knows the played projects, and only them.
        registered: () => launches.map(({ launch, partialRun }) => ({ path: launch.path, name: launch.name, launch, ...(partialRun === true ? { partialRun } : {}) })),
        settings: () => ({ file: '', port: 0 }),
        translate: createTranslator(CATALOGS.en, 'en'),
        locale: () => 'en',
        runnerOf: () => ({
          run: () => Promise.reject(new Error('A served play runs nothing.')),
        }),
      },
      writeSetting: undefined,
      onUnreachable: (error) => { throw error; },
      onReady: resolve,
      exit: () => undefined,
    });
    started = { server, ids: launches.map(({ launch }) => hub.confide(launch)) };
  });
  return { base, ...started! };
}

function closeServer(server: Server): void {
  server.closeAllConnections();
  server.close();
}

/** The data the map of an application's home reads, its texts said in English as the page says them. */
export function mapDataOfPage(page: string): MapFacts {
  const desk = embeddedJson(page, 'deskView') as { readonly map: MapSectionView | null };
  if (desk.map?.data == null) throw new Error('The application has no map: its home embeds no data for one.');
  return mapDataTranslated(desk.map.data, translatorOf(createTranslator(CATALOGS.en, 'en') as PageTranslate, 'en'));
}

/** The chains the home of an application lists for its Box. */
export function boxChainsOfPage(page: string): readonly CrossingChain[] {
  return mapDataOfPage(page).chains as readonly CrossingChain[];
}

/** The model a report page embeds, as its own script reads it. */
export function modelOfPage(page: string): ReportModel {
  const embedded = /<script id="report" type="application\/json">([\s\S]*?)<\/script>/.exec(page);
  if (embedded === null) throw new Error(`The page embeds no report model; it begins with: ${page.slice(0, 200)}`);
  return JSON.parse(embedded[1]!) as ReportModel;
}

/** The gauges a home page draws, by their label: the percent and, where it has one, the fraction. */
export function gaugesOfPage(page: string): Record<string, { readonly percent: string; readonly fraction?: string }> {
  const gauges: Record<string, { percent: string; fraction?: string }> = {};
  for (const { body } of drawnElements(page, 'div', 'gauge')) {
    const fraction = childText(body, 'span', 'gauge-f');
    gauges[childText(body, 'span', 'gauge-l')!] = { percent: childText(body, 'span', 'gauge-n')!, ...(fraction !== undefined ? { fraction } : {}) };
  }
  return gauges;
}
