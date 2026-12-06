import type { WayCoverage } from '../../../../../model/judgements/project/coverage/way-coverage';
import { failingWaysOf, unprovenWaysOf } from '../../../../../model/judgements/project/coverage/way-judgements';
import { codeOfAccessOutcome, type FrontSynthesis } from '../../../../../model/judgements/project/front-facet';
import { LAYOUT_ROUTE } from '../../../../../model/judgements/project/coverage/action-coverage';
import { catalogText, listed, type CatalogText, type ViewText } from '../../../../../support/view-text';
import { guidanceText, type GuidanceItem, type GuidanceSheetView } from '../../shared/guidance/guidance-sheet-view';
import { failingWayItem, unprovenWayItem, unprovenWaysTexts } from '../../shared/guidance/way-items';

export interface GuidanceAction {
  readonly role: string;
  readonly name: string;
  readonly copies?: number;
  readonly container?: string;
  readonly shot?: unknown;
}

/** What the sheets of a front's cards read: the run's synthesis, the actions it touched, its ways, and how to name them. */
export interface FrontGuidanceReading {
  readonly playedOutsideRun: boolean;
  readonly ofAPart: boolean;
  readonly synthesis: Pick<FrontSynthesis, 'unvisitedPages' | 'access' | 'contradictions' | 'untestedOnReserved' | 'untestedAnonymous'> & {
    readonly matrix: { readonly rows: readonly { readonly route: string; readonly access?: string }[] };
  };
  readonly coverage: {
    readonly neverEnabled: readonly (GuidanceAction & { readonly route: string })[];
    readonly scopesNotFound: readonly { readonly route: string; readonly roots: readonly string[] }[];
  } | null;
  readonly ways: readonly WayCoverage[];
  readonly openToAnonymous: readonly string[];
  readonly pageName: (route: string) => string;
  readonly actionLabel: (action: GuidanceAction) => ViewText;
}

const SECTION_OF: Readonly<Record<string, string>> = {
  'access-contradictions': 'fhRights',
  'reserved-rights': 'fhRights',
  'anonymous-access': 'fhRights',
  'failing-ways': 'fhWays',
  'unproven-ways': 'fhWays',
};

const camelCaseOf = (key: string): string => key.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

export function frontGuidanceSheetOf(key: string, reading: FrontGuidanceReading): GuidanceSheetView {
  const section = SECTION_OF[key];
  return {
    title: { key: `front.check.${camelCaseOf(key)}.title` } as CatalogText,
    explanation: guidanceText(key, 'explanation'),
    resolution: guidanceText(key, 'resolution'),
    ...(key === 'unproven-ways' ? unprovenWaysTexts(reading.playedOutsideRun) : null),
    items: reading.ofAPart ? [] : itemsOf(key, reading),
    go: section === undefined ? null : { label: { key: `front.check.${camelCaseOf(key)}.go` } as CatalogText, to: { kind: 'section', id: section } },
  };
}

function itemsOf(key: string, reading: FrontGuidanceReading): GuidanceItem[] {
  const { synthesis, coverage, ways, pageName, actionLabel } = reading;
  const page = (route: string, detail: ViewText | null = route, label: ViewText = pageName(route)): GuidanceItem =>
    route === LAYOUT_ROUTE ? { label: catalogText('front.allPages'), detail, opens: null } : { label, detail, opens: { kind: 'page', route } };
  switch (key) {
    case 'unvisited-pages':
      return synthesis.unvisitedPages.map((route) => page(route));
    case 'scope-not-found':
      return (coverage?.scopesNotFound ?? []).map((scope) => page(scope.route, scope.roots.join(', ')));
    case 'never-enabled':
      return (coverage?.neverEnabled ?? []).map((action) => {
        const item = page(action.route, pageName(action.route), actionLabel(action));
        return shownByImage(action) ? { ...item, shots: [{ shot: action.shot }] } : item;
      });
    case 'access-pages':
      return synthesis.access.filter((outcome) => outcome.route === undefined).map((outcome) => ({ label: codeOfAccessOutcome(outcome.role), detail: `PageRole.${outcome.role}`, opens: null }));
    case 'access-outcomes':
      return synthesis.access
        .filter((outcome) => outcome.route !== undefined && !outcome.tested)
        .map((outcome) => page(outcome.route!, outcome.route!, `${codeOfAccessOutcome(outcome.role)} · ${pageName(outcome.route!)}`));
    case 'access-contradictions':
      return synthesis.contradictions.map((contradiction) => page(contradiction.route, listed(contradiction.refusals.map(codeOfAccessOutcome), 'comma')));
    case 'anonymous-admitted':
      return reading.openToAnonymous.map((name) => ({ label: name, detail: catalogText('guide.anonymousAdmitted.item'), opens: { kind: 'useCase', name } }));
    case 'reserved-rights':
      return synthesis.untestedOnReserved.map((untested) => page(untested.route, catalogText(`guide.reservedRights.${untested.missing}` as CatalogText['key'])));
    case 'anonymous-access':
      return synthesis.untestedAnonymous.map((route) => {
        const access = synthesis.matrix.rows.find((row) => row.route === route)?.access;
        return page(route, catalogText(access === 'public' ? 'guide.anonymousAccess.getsIn' : 'guide.anonymousAccess.refused'));
      });
    case 'failing-ways':
      return failingWaysOf(ways).map(failingWayItem);
    case 'unproven-ways':
      return unprovenWaysOf(ways, true).map((way) => unprovenWayItem(way, reading.playedOutsideRun));
    default:
      return [];
  }
}

// Two actions without a name read the same: only their image tells the reader which one is meant.
function shownByImage(action: GuidanceAction): boolean {
  return action.name === '' && action.shot !== undefined;
}
