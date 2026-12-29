import { holeScenariosOf, type HoleEffect, type HoleRunReading, type UseCaseHoles } from '../../../../../../model/judgements/project/migration/use-case-holes';
import { listed, catalogText, type ViewText, type CatalogText } from '../../../../../../support/view-text';

export interface AssertedFamily {
  readonly family: string;
  readonly count: number;
  readonly names: readonly string[];
}

/** No asserted effect is stated outright, an empty strip: that silence is the hole made visible. */
export function assertedStripOf(scenario: {
  readonly effects?: readonly { readonly family: string; readonly system?: string; readonly label?: string }[];
  readonly stateChanges?: readonly { readonly family: string; readonly system?: string; readonly label?: string }[];
}): AssertedFamily[] {
  const byFamily = new Map<string, string[]>();
  for (const effect of [...(scenario.effects ?? []), ...(scenario.stateChanges ?? [])])
    byFamily.set(effect.family, [...(byFamily.get(effect.family) ?? []), effect.system || effect.label || '']);
  return [...byFamily].map(([family, names]) => ({ family, count: names.length, names }));
}

/** A fingerprint (« N more entries ») knows a count, not the rows: nothing to open. */
export function openableGapOf(gap: { readonly samples?: readonly string[] }): boolean {
  return Boolean(gap.samples && gap.samples.length);
}

export interface HolesLabels {
  readonly changeSaid: (effect: HoleEffect) => ViewText;
  readonly familyOf: (system: string) => string;
}

export interface HoleGapShown {
  readonly system: string;
  readonly family: string;
  readonly change: ViewText;
  readonly payload: HoleEffect | null;
}

/** What the overlay of the holes shows: each use case with the effects none of its scenarios checks. */
export interface HolesScreen {
  readonly empty: CatalogText | null;
  readonly blocks: readonly {
    readonly action: string;
    readonly go: CatalogText;
    readonly count: number;
    readonly countLabel: CatalogText;
    readonly gaps: readonly HoleGapShown[];
  }[];
}

export interface HoleScenariosLabels<Scenario, Script> {
  readonly typeSaid: (family: string) => ViewText;
  readonly statusOf: (scenario: Scenario) => string | undefined;
  readonly statusSaid: (status: string) => ViewText;
  readonly scriptOf: (scenario: Scenario) => Script;
}

export interface HoleScenarioCard<Script> {
  readonly produces: { readonly label: CatalogText; readonly hint: CatalogText } | null;
  readonly strip: readonly { readonly family: string; readonly title: CatalogText; readonly count: number | null }[] | null;
  readonly stripEmpty: CatalogText | null;
  readonly status: { readonly status: string; readonly label: ViewText } | null;
  readonly script: Script;
}

/** What the dialog of the scenarios of a hole shows. */
export interface HoleScenariosScreen<Script> {
  readonly title: string;
  readonly cards: readonly HoleScenarioCard<Script>[];
  readonly empty: CatalogText | null;
}

// The labels are given, not imported: the page, which declares these functions too, knows no import.
export function holesScreenOf(holes: readonly UseCaseHoles[], labels: HolesLabels): HolesScreen {
  return {
    empty: holes.length === 0 ? { key: 'holes.none' } : null,
    blocks: holes.map((hole) => ({
      action: hole.action,
      go: { key: 'holes.seeScenarios' },
      count: hole.gaps.length,
      countLabel: { key: 'holes.count', params: { count: hole.gaps.length } },
      gaps: hole.gaps.map((gap) => ({ system: gap.system, family: labels.familyOf(gap.system), change: labels.changeSaid(gap), payload: openableGapOf(gap) ? gap : null })),
    })),
  };
}

export function holeScenariosScreenOf<Scenario extends { readonly actions?: readonly string[]; readonly effects?: readonly { readonly family: string; readonly system?: string; readonly label?: string }[]; readonly stateChanges?: readonly { readonly family: string; readonly system?: string; readonly label?: string }[] }, Script>(
  action: string,
  holes: readonly UseCaseHoles[],
  scenarios: readonly Scenario[],
  runsOf: (scenario: Scenario) => readonly HoleRunReading[],
  labels: HoleScenariosLabels<Scenario, Script>,
): HoleScenariosScreen<Script> {
  const cards = holeScenariosOf(action, holes, scenarios, runsOf).map(({ scenario, produces }): HoleScenarioCard<Script> => {
    const strip = assertedStripOf(scenario);
    const status = labels.statusOf(scenario);
    return {
      produces: produces ? { label: { key: 'holes.produces' }, hint: { key: 'holes.producesHint' } } : null,
      strip: strip.length === 0 ? null : strip.map((entry) => ({ family: entry.family, title: catalogText('holes.strip.title', { type: labels.typeSaid(entry.family), names: listed(entry.names, 'comma') }), count: entry.count > 1 ? entry.count : null })),
      stripEmpty: strip.length === 0 ? { key: 'holes.noAssertedEffect' } : null,
      status: status ? { status, label: labels.statusSaid(status) } : null,
      script: labels.scriptOf(scenario),
    };
  });
  return { title: action, cards, empty: cards.length === 0 ? { key: 'explore.noScenario' } : null };
}
