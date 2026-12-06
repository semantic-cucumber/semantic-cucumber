import type { MessageKey } from '../../../../../i18n/catalogs';
import { actionCoverageShownOf, measuresOfTheSuiteLeftOut } from '../../../../../model/judgements/project/run/coverage-shown';
import type { Translate } from '../../../../../i18n/translate';
import type { Translate as ReportTranslate } from '../../../../shell/start/page-context';
import { cardRuns, cssOfLocator, declaredElements, elementCatalog, pageLabel, stackCards, undeclaredCards } from '../../../../../model/judgements/project/front-facet';
import { elementUseOf } from '../../../../../model/judgements/project/element-use';
import { elementRunOf } from '../element-run';
import {
  declaredItemOf,
  frontElementsScreenOf,
  type DeclaredItem,
  type ElementCardReading,
  type ElementFamily,
  type FrontElementsScreen,
} from './front-elements-view';
import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { textMatches } from '../text-search';

/** What the reader chose on the Elements of a front: the family shown, the text searched, the stacks unfolded. */
export interface ElementChoice {
  readonly family: ElementFamily;
  readonly text: string;
  readonly expanded: ReadonlySet<string>;
}

export const ELEMENT_FAMILIES: readonly ElementFamily[] = ['read', 'touch', 'undeclared'];

/** The Elements of a front for what the reader chose; with the declared elements its cards show, and the undeclared ones. */
export interface FrontElements {
  readonly screen: FrontElementsScreen;
  readonly found: readonly DeclaredItem[];
  readonly stacked: readonly ElementCardReading[];
}

type CatalogPage = Parameters<typeof elementCatalog>[0][number] & Parameters<typeof declaredItemOf>[1];

/**
 * The Elements of a front: every declared element across pages, grouped by what it is, then what the screens showed
 * that no declaration names; the labels seen at one place stacked, as on a page.
 */
export function frontElementsOf(model: ReportModel, choice: ElementChoice, translate: ReportTranslate, shotsShown: boolean): FrontElements {
  const say = translate as Translate<MessageKey>;
  const pages = (model.pages ?? []) as unknown as readonly CatalogPage[];
  const coverage = actionCoverageShownOf(model as unknown as { readonly actionCoverage?: { readonly pages: Parameters<typeof undeclaredCards>[0] } });
  const pageOf = (route: string) => pages.find((page) => (page.route ?? '*') === route);
  const placeName = (route: string) => (route === '*' ? say('front.allPages') : capitalizeFirst(pageLabel(route, pages as never)));
  const locatorOf = (element: { readonly route: string; readonly key: string }) => {
    const page = pageOf(element.route);
    const target = (page?.targets ?? []).find((candidate) => candidate.key === element.key);
    const region = (page?.regions ?? []).find((candidate) => candidate.key === element.key);
    return target ? target.locator : region ? (region.locator ?? region.selector) : undefined;
  };
  const run = elementRunOf(model);
  const scenariosOf = (element: { readonly route: string; readonly key: string }, region: boolean) =>
    elementUseOf(pageOf(element.route) ?? { kind: element.route === '*' ? 'layout' : 'page', route: element.route }, element.key, region, run).scenarios;
  const catalog = elementCatalog(pages, run);
  const retained = catalog
    .map((group) => ({
      family: group.family,
      type: group.type,
      items: group.elements
        .filter((element) => textMatches(choice.text, [element.description, element.key, locatorOf(element), placeName(element.route)]))
        .map((element) => declaredItemOf(element, pageOf(element.route) ?? {}, group.family, group.type, cssOfLocator, scenariosOf)),
    }))
    .filter((group) => group.items.length);
  const allUndeclared = coverage ? undeclaredCards(coverage.pages, say) : [];
  const undeclared = allUndeclared.filter((card) => textMatches(choice.text, [card.name, card.description, card.locator, placeName(card.route)]));
  const stacked = stackCards(undeclared, choice.expanded, say) as ElementCardReading[];
  const screen = frontElementsScreenOf(
    {
      declared: declaredElements(pages as never),
      catalog,
      retained,
      undeclaredTotal: allUndeclared.length,
      undeclared,
      stacked,
      runs: cardRuns(stacked, choice.expanded, say),
      family: choice.family,
      text: choice.text,
      executed: Boolean(model.execution),
      ofAPart: measuresOfTheSuiteLeftOut(model),
      hasCoverage: Boolean(coverage),
      shotsShown,
    },
    { placeName: (route) => (route === '*' ? { key: 'front.allPages' } : capitalizeFirst(pageLabel(route, pages as never))) },
  );
  return { screen, found: retained.filter((group) => group.family === choice.family).flatMap((group) => group.items), stacked };
}
