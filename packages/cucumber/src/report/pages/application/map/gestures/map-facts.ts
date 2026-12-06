import type { PanelFlowStep, PanelMark, ChainLinePiece } from '../panel/panel-reading';
import type { ArrowScenariosWords, CallPanelWords } from '../panel/call-panel-reading';
import type { EventPanelWords, LinkWords, OriginWords } from '../panel/event-panel-reading';
import type { HolesButtonWords, ServicePanelWords } from '../panel/service-panel-reading';
import type { CallDetail, IncomingDetail, UncalledDetail } from '../panel/call-details-view';
import type { EventProofView } from '../panel/event-proof-view';
import type { HoleTarget } from '../panel/hole-list-view';
import type { MapElement, MapElements } from '../map-elements';
import type { ArrowPayload } from '../application-map';
import type { CallScenario, CrossingChain, CrossingScenario } from '../../../../../model/judgements/application/crossing-scenarios';

/** Every word the map's gestures say, in the reader's language, their parameters left between braces. */
export type MapGestureWords = ArrowScenariosWords &
  CallPanelWords &
  EventPanelWords &
  LinkWords &
  OriginWords &
  ServicePanelWords & { readonly open: string; readonly trunk: string };

/** A chain of the map with its line of marks, as the gestures list it under an arrow. */
export type MapChain = CrossingChain & { readonly line: readonly ChainLinePiece[] };

/** What the map's gestures read, its words said: what Node worked out once for the whole map. */
export interface MapFacts extends MapElements {
  readonly chains: readonly MapChain[];
  readonly arrows: readonly ArrowPayload[];
  readonly proofs: Readonly<Record<string, EventProofView<string>>>;
  readonly receivers: Readonly<Record<string, number>>;
  readonly calls: readonly (CallDetail<string> & { readonly scenarios: readonly CallScenario[] })[];
  readonly incoming: readonly IncomingDetail<string>[];
  readonly uncalled: readonly UncalledDetail<string>[];
  readonly holes: readonly { readonly heading: string; readonly holes: readonly HoleTarget<string>[] }[];
  readonly holesTitle: string;
  readonly holesCount: HolesButtonWords['count'];
  readonly holesCountOf: HolesButtonWords['countOf'];
  readonly holesSaid: HolesButtonWords['said'];
  readonly causes: Readonly<Record<string, readonly (readonly (PanelFlowStep & { readonly text: string })[])[]>>;
  readonly map: {
    readonly width: number;
    readonly height: number;
    readonly origin: number;
    readonly nodes: Readonly<Record<string, { readonly x: number; readonly y: number; readonly height: number }>>;
  };
  readonly icons: Readonly<Record<string, string>>;
  readonly services: Readonly<Record<string, { readonly mark: PanelMark; readonly frame: string; readonly report?: string }>>;
  readonly words: MapGestureWords;
}

/** A scenario that takes the arrow shown: on a chain of events, or behind an HTTP arrow. */
export interface MapEntry {
  readonly id: string;
  readonly scenario: CrossingScenario & { readonly routes?: readonly string[] };
  readonly chain?: MapChain;
  readonly call?: number;
}

export type { MapElement };
