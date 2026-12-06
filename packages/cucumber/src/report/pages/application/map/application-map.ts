import type { ProjectChoice } from '../../../../workspace/registry/applications/project-choices';
import type { ApplicationExchanges } from '../../../../model/judgements/application/application-exchanges';
import type { ArrowProof } from '../../../../model/judgements/application/arrow-proof';
import type { CallScenario, CrossingChain } from '../../../../model/judgements/application/crossing-scenarios';
import applicationMapStyle from './application-map.css';

/** A service of the application whose frozen model the page shows: its project, and its rank among the served ones. */
export interface MapService {
  readonly project: ProjectChoice;
  readonly index: number;
}

/** What an arrow of the map carried: as its emitter published it, as its receiver's suite gave it. */
export interface ArrowPayload {
  readonly fromService: string;
  /** None for an event no service of the application is tested receiving. */
  readonly toService?: string;
  readonly eventId: string;
  readonly published?: string;
  readonly received?: string;
  /** How many scenarios of the receiver receive it. */
  readonly receivers: number;
}

/** What the map of an application shows: its exchanges, and the scenarios that make them. */
export interface ApplicationMapView {
  /** The services whose last run froze a model, each with its rank among them: what the embedded Boxes are read from. */
  readonly services: readonly MapService[];
  readonly chains: readonly CrossingChain[];
  readonly exchanges: ApplicationExchanges;
  readonly arrows: readonly ArrowPayload[];
  /** For each HTTP arrow of the map, in its order, the scenarios of its caller that made its calls. */
  readonly callScenarios?: readonly (readonly CallScenario[])[];
  /** What each event arrow proves, by the content of its messages; an arrow without one is not judged. */
  readonly proofs?: readonly ArrowProof[];
  /** The application's name, which the map's texts give rather than a bare "the application". */
  readonly application?: string;
}

/** The map's side panel, the scenario it shows, and the Box over the page. */
export const APPLICATION_MAP_STYLE: string = applicationMapStyle;
