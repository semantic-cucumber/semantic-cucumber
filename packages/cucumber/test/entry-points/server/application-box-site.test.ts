import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../../src/model/check';
import type { ProjectChoice } from '../../../src/workspace/registry/applications/project-choices';
import { buildReportModel, type ReportModel } from '../../../src/model/judgements/project/model';
import { ApplicationBoxSite } from '../../../src/entry-points/server/application-box-site';

let home: string;

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-box-')));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

/** A real frozen model, its one scenario made to emit or receive the event. */
function frozen(folder: string, side: { emits?: string; receives?: string }): ReportModel {
  const root = path.join(home, folder);
  fs.mkdirSync(path.join(root, 'features'), { recursive: true });
  fs.writeFileSync(path.join(root, 'features', 'a.feature'), `Feature: ${folder}\n\n  Scenario: In ${folder}\n    Given a step\n`);
  const model = buildReportModel(check({ root }), { project: `${folder}-as-frozen` });
  const scenarios = model.scenarios.map((scenario) => ({ ...scenario, ...(side.emits !== undefined ? { emittedEvents: [side.emits] } : {}), ...(side.receives !== undefined ? { events: [side.receives] } : {}) }));
  return {
    ...model,
    emittedEvents: side.emits === undefined ? [] : [side.emits],
    events: side.receives === undefined ? [] : [{ id: side.receives, scenarios: 1 }],
    scenarios,
    scenariosWithOneAct: scenarios,
  } as unknown as ReportModel;
}

const project = (name: string): ProjectChoice => ({ id: name, name, path: `/work/${name}`, live: true, current: false, application: 'Acme' });

function site(): ApplicationBoxSite {
  return new ApplicationBoxSite(
    [
      { project: project('catalog'), model: frozen('catalog', { emits: 'PriceChanged' }) },
      { project: project('api'), model: frozen('api', { receives: 'PriceChanged' }) },
    ],
    'en',
  );
}

describe("the map of an application and the Boxes behind it, on the server", () => {
  it('gives the map the chains between its services, by the scenarios where they start', () => {
    const { chains, services } = site().view();

    expect(chains.map((chain) => ({ eventId: chain.eventId, route: chain.route, titles: chain.scenarios.map((scenario) => scenario.title) }))).toEqual([
      { eventId: 'PriceChanged', route: ['catalog', 'api'], titles: ['In catalog'] },
    ]);
    expect(services.map(({ project, index }) => `${project.name}:${index}`)).toEqual(['catalog:0', 'api:1']);
  });

  it('tells the map a service whose run of reference played part of the suite', () => {
    const view = new ApplicationBoxSite(
      [
        { project: project('catalog'), model: frozen('catalog', { emits: 'PriceChanged' }) },
        { project: project('api'), model: frozen('api', { receives: 'PriceChanged' }), partial: { played: 1, total: 3 } },
      ],
      'en',
    ).view();

    expect(view.exchanges.services.map((service) => service.partial)).toEqual([undefined, { played: 1, total: 3 }]);
  });

  it('links a call to a service whose model lacks its API by the API the project declares', () => {
    const calling = { ...frozen('front', {}), apis: [{ system: 'stock-alerts', endpoints: [{ key: 'stock-alerts:list', method: 'GET', path: '/stock-alerts' }] }] } as unknown as ReportModel;
    const serving = { ...frozen('api', {}), http: null } as unknown as ReportModel;
    const linked = (declaredRoutes?: { method: string; path: string }[]) =>
      new ApplicationBoxSite([{ project: project('front'), model: calling }, { project: project('api'), model: serving, ...(declaredRoutes === undefined ? {} : { declaredRoutes }) }], 'en').view().exchanges.http?.links;

    expect(linked([{ method: 'GET', path: '/stock-alerts' }])?.map((link) => `${link.fromService}>${link.toService}`)).toEqual(['front>api']);
    expect(linked()).toEqual([]);
  });

  it('leads an old link to the Box view to the map, the scenario it named kept', () => {
    const page = site().render('box') ?? '';

    expect(page).toContain(`location.replace('./' + (location.hash || '#exchanges'))`);
    expect(page).toContain('<meta http-equiv="refresh" content="0; url=./#exchanges">');
  });

  it("serves a service's report with the application's links, its services named as the server lists them", () => {
    const report = site().render('service/0') ?? '';

    expect(report).toContain('"eventId":"PriceChanged","fromService":"catalog","toService":"api","fromIndex":0,"toIndex":1');
  });

  it("serves the model the report's zoom asks for, and nothing past the services", () => {
    expect(JSON.parse(site().render('model/1') ?? '{}').project).toBe('api');
    expect(site().render('model/2')).toBeUndefined();
    expect(site().render('service/7')).toBeUndefined();
    expect(site().render('elsewhere')).toBeUndefined();
  });

  it('serves the zoom a model frozen before scenarios named their failures with its failing inputs down', () => {
    const api = frozen('api', { receives: 'PriceChanged' });
    const beforeFailures = {
      ...api,
      scenarios: api.scenarios.map(({ failures: _failures, ...scenario }) => ({
        ...scenario,
        inputs: [{ system: 'orders', family: 'partner', ops: ['Read an order'], failing: true }],
      })),
    } as unknown as ReportModel;
    const served = new ApplicationBoxSite([{ project: project('api'), model: beforeFailures }], 'en').render('model/0') ?? '{}';

    expect(JSON.parse(served).scenarios[0].failures).toEqual([{ system: 'orders', family: 'partner' }]);
  });

  it('serves the zoom a model frozen before scenarios, as it is', () => {
    const { scenarios: _scenarios, ...beforeScenarios } = frozen('api', { receives: 'PriceChanged' });
    const served = new ApplicationBoxSite([{ project: project('api'), model: beforeScenarios as ReportModel }], 'en').render('model/0') ?? '{}';

    expect(JSON.parse(served)).toMatchObject({ project: 'api', actions: beforeScenarios.actions });
    expect(JSON.parse(served).scenarios).toBeUndefined();
  });

  it('draws the HTTP calls between the services beside the chains of events', () => {
    const calling = { ...frozen('catalog', { emits: 'PriceChanged' }), apis: [{ system: 'api', view: 'api', variable: 'api', family: 'http', endpoints: [{ key: 'api:read', operation: 'read', description: '', kind: 'query', method: 'GET', path: '/products' }] }] };
    const serving = { ...frozen('api', { receives: 'PriceChanged' }), http: { routes: [{ method: 'GET', path: '/products' }] } };
    const { exchanges } = new ApplicationBoxSite([{ project: project('catalog'), model: calling as unknown as ReportModel }, { project: project('api'), model: serving as unknown as ReportModel }], 'en').view();

    expect(exchanges.edges.map((edge) => `${edge.fromService}>${edge.eventId}>${edge.toService}`)).toEqual(['catalog>PriceChanged>api']);
    expect(exchanges.http?.links.map((link) => `${link.fromService}>${link.toService}`)).toEqual(['catalog>api']);
  });

  it('lists behind an HTTP arrow every scenario its count holds, one with several When among them', () => {
    const catalog = frozen('catalog', {});
    const [scenario] = catalog.scenarios;
    const execution = { byScenario: { [scenario!.key]: { status: 'passed', outboundCalls: [{ operation: 'api:read', count: 1 }] } } };
    const api = { system: 'api', view: 'api', variable: 'api', family: 'http', endpoints: [{ key: 'api:read', operation: 'read', description: '', kind: 'query', method: 'GET', path: '/products' }] };
    const calling = { ...catalog, scenariosWithOneAct: [], apis: [api], execution };
    const serving = { ...frozen('api', {}), http: { routes: [{ method: 'GET', path: '/products' }] } };
    const { exchanges, callScenarios } = new ApplicationBoxSite([{ project: project('catalog'), model: calling as unknown as ReportModel }, { project: project('api'), model: serving as unknown as ReportModel }], 'en').view();

    expect(exchanges.http?.links[0]?.routes.map((route) => route.calls?.scenarios)).toEqual([[scenario!.key]]);
    expect(callScenarios?.map((listed) => listed.map(({ title }) => title))).toEqual([['In catalog']]);
  });

  it('draws a service without a run, greyed, and serves the Boxes of those that ran only', () => {
    const site = new ApplicationBoxSite([{ project: project('fresh') }, { project: project('catalog'), model: frozen('catalog', { emits: 'PriceChanged' }) }], 'en');

    expect(site.view().exchanges.services.map((service) => `${service.name}:${service.measured}`)).toEqual(['fresh:false', 'catalog:true']);
    expect(site.view().services.map(({ project, index }) => `${project.name}:${index}`)).toEqual(['catalog:0']);
    expect(site.pages()).toEqual(['box', 'service/0', 'model/0']);
  });
});
