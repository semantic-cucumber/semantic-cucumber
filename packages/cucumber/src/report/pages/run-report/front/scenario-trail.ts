import type { TrailLevel } from '../../../ui/components/SheetTrail';
import type { FrontOpeners } from './front-openers';
import { displayNameOf } from './front-runs';

/** What a front's sheet asks of the page to show a scenario in its trail: its detail lent. */
export interface ScenarioTrailLinks {
  readonly lendFrontScenario?: (place: Element, key: string) => (() => void) | null;
}

/**
 * A scenario shown in a front sheet's trail: its detail lent by the page, given back when the trail leaves it, and the
 * way out to the Scenarios.
 */
export function scenarioLevelOf(
  key: string,
  scenario: { readonly label?: string },
  links: ScenarioTrailLinks,
  openers: Pick<FrontOpeners, 'openScenario'>,
  words: { readonly translate: (key: string) => string; readonly record: (push: boolean) => void },
): TrailLevel {
  return {
    label: displayNameOf(scenario),
    leave: {
      label: words.translate('front.sheet.openInScenarios'),
      go: () => {
        openers.openScenario(key);
        words.record(true);
      },
    },
    lend: (place) => links.lendFrontScenario?.(place, key),
  };
}
