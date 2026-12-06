import type { ProjectChoice } from '../../../../../workspace/registry/applications/project-choices';
import type { ApplicationMapView } from '../application-map';
import { callDetailsOf, causeDetailsOf, chainLineOf, incomingDetailsOf, uncalledDetailsOf } from '../panel/call-details-view';
import { eventProofOf } from '../panel/event-proof-view';
import { holeListOf } from '../panel/hole-list-view';
import { mapElementsOf } from '../map-elements';
import type { ExchangeGeometry } from './exchange-geometry';
import { catalogText, type CatalogText } from '../../../../../support/view-text';
import type { Counted, MapData } from '../map-texts';
import { projectMark } from '../../../../ui/components/project-mark';
import { projectHref } from '../../../shared/page-addresses';
import { ACTOR_KINDS_IN_ORDER } from '../../../../ui/actor-kinds';

/** Above the map, the room the label of who starts a chain takes on the top edge of its first service. */
export const ORIGIN_SPACE = 14;

function counted(text: CatalogText): Counted {
  return { counted: text };
}

/**
 * What the map reads at each choice of the reader: the chains and their scenarios, what Node worked
 * out once per arrow, hole and cause, each service's mark and addresses, and the words it says, as keys of the catalog.
 */
export function mapDataOf(view: ApplicationMapView, geometry: ExchangeGeometry): MapData {
  const { services, chains, exchanges, arrows, callScenarios = [] } = view;
  const marks = new Map(services.map(({ project }) => [project.name, projectMark(project.name, project.path)]));
  return {
    chains: chains.map((chain) => ({ ...chain, line: chainLineOf(chain.shape, marks) })),
    arrows,
    proofs: Object.fromEntries((view.proofs ?? []).map((proof) => [`${proof.fromService}|${proof.eventId}|${proof.toService}`, eventProofOf(proof)])),
    // How many scenarios of its receiver an event arrow reaches, from the exchanges themselves: payloads may be missing.
    receivers: Object.fromEntries(exchanges.edges.map((edge) => [`${edge.fromService}|${edge.eventId}|${edge.toService}`, edge.toScenarios])),
    calls: callDetailsOf(exchanges).map((detail, index) => ({ ...detail, scenarios: callScenarios[index] ?? [] })),
    incoming: incomingDetailsOf(exchanges),
    uncalled: uncalledDetailsOf(exchanges),
    holes: holeListOf(exchanges),
    holesTitle: catalogText('exchange.holes.title'),
    holesCount: { one: catalogText('exchange.holes.count', { count: 1 }), other: counted(catalogText('exchange.holes.count', { count: 2 })) },
    holesCountOf: {
      one: catalogText('exchange.holes.countOf', { count: 1, total: '{total}' }),
      other: counted(catalogText('exchange.holes.countOf', { count: 2, total: '{total}' })),
    },
    holesSaid: { one: catalogText('exchange.holes.button', { count: 1 }), other: counted(catalogText('exchange.holes.button', { count: 2 })) },
    causes: causeDetailsOf(exchanges),
    ...mapElementsOf(exchanges),
    map: {
      width: geometry.width,
      height: geometry.height,
      origin: ORIGIN_SPACE,
      nodes: Object.fromEntries(geometry.nodes.map((node) => [node.name, { x: node.x, y: node.y, height: node.height }])),
    },
    icons: ACTOR_ICONS,
    services: Object.fromEntries(
      services.map(({ project, index }) => [
        project.name,
        { mark: projectMark(project.name, project.path), frame: `service/${index}?embed=box&scenario=`, report: reportHref(project) },
      ]),
    ),
    words: {
      unreceived: catalogText('applicationBox.unreceived'),
      noCaller: catalogText('applicationBox.noCaller'),
      noCredible: catalogText('exchange.proof.noCredible'),
      oneDifference: catalogText('exchange.proof.differences', { count: 1 }),
      differences: counted(catalogText('exchange.proof.differences', { count: 2 })),
      flow: catalogText('exchange.flow.title'),
      causesTitle: catalogText('exchange.causes.title'),
      passed: catalogText('applicationBox.passed'),
      failed: catalogText('applicationBox.failed'),
      open: catalogText('applicationBox.open', { service: '{service}' }),
      kinds: Object.fromEntries(ACTOR_KINDS_IN_ORDER.map((kind) => [kind, catalogText(`actorKind.${kind}`)])),
      receives: catalogText('applicationBox.receives', { event: '{event}' }),
      receivesPush: catalogText('applicationBox.receivesPush', { event: '{event}' }),
      fromOutside: catalogText('applicationBox.fromOutside'),
      edgeOne: catalogText('exchange.detail.edge', { from: '{from}', to: '{to}', count: 1 }),
      edgeOther: counted(catalogText('exchange.detail.edge', { from: '{from}', to: '{to}', count: 2 })),
      loose: catalogText('exchange.detail.loose', { from: '{from}' }),
      unjudged: catalogText('exchange.proof.unjudged'),
      reliability: catalogText('exchange.proof.reliability'),
      method: catalogText('exchange.proof.method'),
      unknown: catalogText('exchange.proof.level.unjudged'),
      byNameOnly: catalogText('exchange.proof.method.name'),
      ...CALL_SAMPLE_WORDS,
      published: catalogText('applicationBox.published', { service: '{service}' }),
      received: catalogText('applicationBox.received', { service: '{service}' }),
      nonePublished: catalogText('applicationBox.nonePublished'),
      noneReceived: catalogText('applicationBox.noneReceived'),
      scenario: catalogText('applicationBox.scenario'),
      openBox: catalogText('applicationBox.openBox'),
      otherOne: catalogText('applicationBox.others', { count: 1 }),
      otherMany: counted(catalogText('applicationBox.others', { count: 2 })),
      filter: catalogText('applicationBox.filter'),
      serviceLinks: catalogText('exchange.service.links', { service: '{service}' }),
      emits: catalogText('exchange.service.emits'),
      receivesFrom: catalogText('exchange.service.receives'),
      callsTo: catalogText('exchange.service.calls'),
      calledBy: catalogText('exchange.service.calledBy'),
      noLink: catalogText('exchange.service.none'),
      trunk: counted(catalogText('exchange.trunk', { from: '{from}', count: 2 })),
      outsideApi: catalogText('exchange.service.outsideApi'),
      ambiguousCall: catalogText('exchange.service.ambiguousCall'),
    },
  };
}

const CALL_SAMPLE_WORDS = {
  sent: catalogText('exchange.call.sent', { service: '{service}' }),
  answered: catalogText('exchange.call.answered', { status: '{status}' }),
  answeredUnknown: catalogText('exchange.call.answeredUnknown'),
  noBody: catalogText('exchange.call.noBody'),
  noResponse: catalogText('exchange.call.noResponse'),
  servedFile: catalogText('exchange.call.servedFile', { name: '{name}', type: '{type}', size: '{size}' }),
  sampleTitle: catalogText('exchange.call.sampleTitle', { scenario: '{scenario}' }),
  nthCall: catalogText('exchange.call.nth', { n: '{n}' }),
};

/** The actor's icon, as the Box of a service draws it: a person, the web for a webhook, a server for the rest. */
const ACTOR_ICONS = {
  person: '<svg class="person" viewBox="0 0 16 16"><circle cx="8" cy="5" r="2.7"/><path d="M2.8 13.4a5.2 5.2 0 0 1 10.4 0"/></svg>',
  globe:
    '<svg class="globe" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.8"/><ellipse cx="8" cy="8" rx="2.6" ry="5.8"/><path d="M2.3 6h11.4M2.3 10h11.4"/></svg>',
  server:
    '<svg class="server" viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="4.2" rx="1"/><rect x="2.5" y="9.3" width="11" height="4.2" rx="1"/><circle cx="5" cy="4.6" r=".6"/><circle cx="5" cy="11.4" r=".6"/></svg>',
  event: '<svg class="event" viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2.2"/><path d="M3.8 7l8.2 6.2L20.2 7"/></svg>',
};

/**
 * The report of a service, opened on a scenario's Box by the page; none for a project the server cannot show.
 * Relative to the page, like the frames: exported for Pages, the site lives under the repository's path.
 */
function reportHref(project: ProjectChoice): string | undefined {
  const href = projectHref(project);
  return href === undefined ? undefined : `../..${href.replace(/home$/, '')}`;
}
