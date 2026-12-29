import type { HttpRoute } from '../../analysis/declarations/actions';
import type { Locale } from '../../i18n';
import type { ProjectChoice } from '../../workspace/registry/applications/project-choices';
import { exchangesOf, serviceExchangesOf, type ApplicationExchanges, type ExchangingService, type PartialRun } from '../../model/judgements/application/application-exchanges';
import { partnersOf } from '../../model/judgements/application/application-partners';
import type { ApplicationMapView } from '../../report/pages/application/map/application-map';
import { mapColumnsOf } from '../../report/pages/application/map/drawing/exchange-geometry';
import { arrowProofsFor } from '../../model/judgements/application/arrow-proof';
import { callScenariosOf, crossingChainsOf, type CallScenario, type CrossingChain, type CrossingService, type ScenarioGlimpse } from '../../model/judgements/application/crossing-scenarios';
import { linkReports } from '../../model/facts/project/cross-service';
import { arrowPayloadsFor, crossLinksFor } from '../../model/judgements/application/cross-service-links';
import { httpArrowsOf } from '../../model/judgements/application/http-links';
import { holesOf, type MapHole } from '../../model/judgements/application/map-holes';
import { branchesApart, type BranchedService, type ServicesOnBranch } from '../../model/judgements/application/service-branches';
import type { UnreadModel } from '../../model/judgements/project/project-glance';
import type { ReportModel } from '../../model/judgements/project/model';
import { renderFromModel, withFailuresNamed } from '../../report/pages/run-report/document/render-report';
import { scenariosWithOneActOf } from '../../model/judgements/project/migration/scenarios-of-one-act';
import { scenarioStatusOf } from '../../model/judgements/project/run/scenario-status';

/** A service of the application, with the model its last run froze; none before a first run. */
export interface FrozenService {
  readonly project: ProjectChoice;
  readonly model?: ReportModel;
  /** Set when its last run is kept and cannot be read. */
  readonly unread?: UnreadModel;
  /** The API the project declares, read anew: what the model lacks when its run could not read it. */
  readonly declaredRoutes?: readonly HttpRoute[];
  /** Set when its model is that of a run of part of the suite, no complete run being kept. */
  readonly partial?: PartialRun;
  /** The branch its run was played on, when it can be told. */
  readonly branch?: string;
}

/**
 * The map of one application and the Boxes behind it, over its services' frozen models: what the map
 * draws, each service's report embedded with the application's links, and the models the report's zoom asks for. A
 * service is addressed by its rank among those that ran, as the report of several models already does.
 */
export class ApplicationBoxSite {
  private readonly ran: readonly { readonly project: ProjectChoice; readonly model: ReportModel }[];
  private readonly models: readonly ReportModel[];
  /** The models of the partners drawn: their arrows' proofs read both suites, as any other arrow's. */
  private readonly partnerModels: readonly ReportModel[];
  private readonly chains: readonly CrossingChain[];
  private readonly exchanges: ApplicationExchanges;
  private readonly callScenarios: readonly (readonly CallScenario[])[];
  private readonly application: string | undefined;
  private readonly branches: readonly BranchedService[];
  private readonly unread: readonly string[];

  /** `outside`: the other projects of the registry, the partners among them drawn beside the services. */
  constructor(
    services: readonly FrozenService[],
    private readonly locale: Locale,
    outside: readonly FrozenService[] = [],
  ) {
    this.ran = services.flatMap(({ project, model }) => (model === undefined ? [] : [{ project, model }]));
    this.branches = services.map(({ project, branch }) => ({ name: project.name, ...(branch !== undefined ? { branch } : {}) }));
    this.unread = services.flatMap(({ project, unread }) => (unread === undefined ? [] : [project.name]));
    this.application = services.find(({ project }) => project.application !== undefined)?.project.application;
    // Each model takes the name the server lists, which the links join on; an older model may lack its own.
    this.models = this.ran.map(({ project, model }) => ({ ...model, project: project.name }));
    // A service without a run is drawn too, greyed.
    const inside: ExchangingService[] = services.map(({ project, model, declaredRoutes, partial }) => ({
      name: project.name,
      ...(model === undefined ? {} : { ...serviceExchangesOf(project.name, model, declaredRoutes), ...(partial !== undefined ? { partial } : {}) }),
    }));
    const partners = partnersOf(
      inside,
      outside.flatMap(({ project, model, declaredRoutes }) =>
        model === undefined ? [] : [{ name: project.name, ...(project.application === undefined ? {} : { application: project.application }), exchanges: serviceExchangesOf(project.name, model, declaredRoutes) }],
      ),
    );
    this.partnerModels = outside.flatMap(({ project, model }) => (model !== undefined && partners.some((partner) => partner.name === project.name) ? [{ ...model, project: project.name }] : []));
    const exchanges = (this.exchanges = exchangesOf([...inside, ...partners]));
    const servicesListing = (scenariosOf: (model: ReportModel) => readonly unknown[]): CrossingService[] =>
      this.ran.map(({ project, model }) => ({
        name: project.name,
        scenarios: scenariosOf(model) as readonly ScenarioGlimpse[],
        statusOf: (key) => scenarioStatusOf(key, model.execution),
        actorKinds: model.actorKinds ?? {},
      }));
    // A chain is proven by the scenarios of one act. The calls behind an HTTP arrow are counted on the whole suite, and
    // listed on it. A model frozen by an older version may lack its scenarios: the service then lists none.
    this.chains = crossingChainsOf(servicesListing(scenariosWithOneActOf), exchanges, mapColumnsOf(exchanges));
    // In the order the map draws its HTTP arrows: the links between services, then the external APIs.
    const arrows = exchanges.http === undefined ? [] : httpArrowsOf(exchanges.http);
    this.callScenarios = callScenariosOf(servicesListing((model) => model.scenarios ?? []), arrows, exchanges.edges);
  }

  /** What the map of the application draws, with the scenarios behind its arrows and where their Boxes are served. */
  view(): ApplicationMapView {
    const services = this.ran.map(({ project }, index) => ({ project, index }));
    return {
      services,
      chains: this.chains,
      exchanges: this.exchanges,
      arrows: arrowPayloadsFor([...this.models, ...this.partnerModels], this.exchanges),
      callScenarios: this.callScenarios,
      proofs: arrowProofsFor([...this.models, ...this.partnerModels], this.exchanges.edges),
      ...(this.application === undefined ? {} : { application: this.application }),
    };
  }

  /** The holes of the map, and what keeps from trusting them: services read on several branches, or not read at all. */
  whatNoTestPlays(): { readonly holes: readonly MapHole[]; readonly branches?: readonly ServicesOnBranch[]; readonly unread?: readonly string[] } {
    const branches = branchesApart(this.branches);
    return { holes: holesOf(this.exchanges), ...(branches === undefined ? {} : { branches }), ...(this.unread.length === 0 ? {} : { unread: this.unread }) };
  }

  /** Every page below the application's address, as `render` takes them: what an export writes. */
  pages(): string[] {
    return ['box', ...this.models.flatMap((_model, rank) => [`service/${rank}`, `model/${rank}`])];
  }

  /**
   * The page at `rest`, below the application's address: `service/<rank>` or `model/<rank>`; `box`, where the Box view
   * once was, leads to the map, the scenario its address names kept; none for another.
   */
  render(rest: string): string | undefined {
    if (rest === 'box') return BOX_MOVED;
    const service = /^service\/(\d+)$/.exec(rest);
    if (service !== null) return this.serviceReport(Number(service[1]));
    const model = /^model\/(\d+)$/.exec(rest);
    return model === null ? undefined : this.model(Number(model[1]));
  }

  /** The model of the service at that rank, as JSON: what the report's zoom asks for; none past the last service. */
  model(rank: number): string | undefined {
    const frozen = this.models[rank];
    return frozen === undefined ? undefined : JSON.stringify(withFailuresNamed(frozen));
  }

  private serviceReport(index: number): string | undefined {
    const model = this.models[index];
    if (model === undefined) return undefined;
    return renderFromModel(model, {
      crossLinks: crossLinksFor(this.models, linkReports(this.models), model.project ?? ''),
      services: this.models.map((other, rank) => ({ index: rank, name: other.project ?? '' })),
      locale: this.locale,
    });
  }
}

/** The Box view now opens on the application's home: an old link lands there, on the scenario or event it named. */
const BOX_MOVED = `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=./#exchanges"><script>location.replace('./' + (location.hash || '#exchanges'));</script>`;
