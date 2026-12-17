import { UNVERIFIED_KINDS, unverifiedRoutesCountOf } from '../../../../../../../../model/facts/run/observed-run';
import { writtenUnprovenSaid } from '../../../../../shared/cases/written-unproven';
import { listed, catalogText, type Listed, type ViewText, type CatalogText } from '../../../../../../../../support/view-text';
import type { RightMark } from '../../../../rights/right-marks';
import { caseSaidOf, effectLabelSaidOf, familySaidOf } from '../../../../../../../ui/text/case-labels';
import { phraseWithNamedParameters, readableLabel } from '../../../../../../../ui/text/labels';
import { markGlyph, unprovenSaidOf } from '../../../../rights/right-marks';
import { useCaseSheetOf, type ContextVerdict, type SheetCaseRow, type SheetContext, type SheetUnproven, type SheetFigures, type UseCaseSheet, type UseCaseSheetModel } from './use-case-sheet';
import type { OutcomeCode } from '../list/use-case-view';
import { domainText } from '../../../../../../../ui/text/domain-label';

export interface StatusShown {
  readonly tone: 'muted' | 'amb' | 'ok' | 'miss';
  readonly text: CatalogText;
  readonly hint?: CatalogText;
}

export interface CaseRowShown {
  readonly trigger?: { readonly name: string; readonly routes: Listed };
  readonly tone: string;
  readonly label: ViewText;
  readonly status: StatusShown;
  readonly outcomes: readonly OutcomeCode[];
  readonly facts: readonly string[];
  readonly authentications: readonly string[];
  readonly scenarios: string;
}

export interface VerdictShown {
  readonly tone: 'leak' | 'neu' | 'unk' | 'ok' | 'role' | 'scope';
  readonly text: CatalogText;
  readonly hint?: CatalogText;
}

export interface ContextShown {
  readonly actor: string;
  readonly roles: readonly string[];
  readonly scopes: readonly CatalogText[];
  readonly relation: CatalogText | null;
  /** Shown when the context says neither role, scope nor relation: « no role », or a dash. */
  readonly empty: CatalogText | 'dash' | null;
  readonly outcomes: readonly (OutcomeCode & { readonly verdict: VerdictShown; readonly faded?: true })[];
}

/** What the sheet of a use case shows, every text decided. */
export interface UseCaseSheetScreen {
  readonly name: string;
  readonly eyebrow: CatalogText;
  readonly meta: { readonly constant: string } | { readonly badge: CatalogText };
  readonly figures: readonly { readonly value: string; readonly label: CatalogText; readonly split?: { readonly scored: Listed; readonly leftOut: CatalogText } }[];
  readonly cases: readonly CaseRowShown[];
  readonly dependencies: {
    readonly summary: { readonly covered: StatusShown; readonly said: CatalogText } | null;
    readonly entries: readonly { readonly failure: StatusShown; readonly system: string; readonly role: CatalogText | null; readonly ops: Listed }[];
  } | null;
  readonly rights: readonly { readonly actor: string; readonly mark: RightMark; readonly glyph: string; readonly said: ViewText; readonly faded?: true }[];
  readonly contexts: readonly ContextShown[] | null;
  readonly effects: readonly { readonly family: string; readonly label: ViewText; readonly generic: boolean; readonly system: string; readonly nature: ViewText }[];
  readonly genericNote: CatalogText | null;
  readonly undeclared: {
    readonly tables: readonly { readonly table: string; readonly database: string; readonly said: CatalogText }[];
    readonly calls: readonly { readonly route: string; readonly said: CatalogText }[];
  } | null;
  readonly unverified: {
    readonly title: CatalogText;
    readonly why: CatalogText;
    readonly groups: readonly { readonly label: CatalogText; readonly routes: readonly string[] }[];
  } | null;
}

// "Covered" beside one outage tested out of three contradicted the end of the run, which names the two others.
function outagesTestedSaid({ tested, owed }: { readonly tested: number; readonly owed: number }): StatusShown {
  if (tested === owed) return { tone: 'ok', text: { key: 'common.covered' } };
  return tested === 0 ? { tone: 'miss', text: { key: 'common.untested' } } : { tone: 'amb', text: { key: 'common.partlyTested' } };
}

const FAILURE_STATUS: Readonly<Record<string, StatusShown>> = {
  tested: { tone: 'ok', text: { key: 'action.failureTested' } },
  missed: { tone: 'amb', text: { key: 'action.failureNeverMet' } },
  unverified: { tone: 'muted', text: { key: 'action.failureUnverified' } },
  suggested: { tone: 'muted', text: { key: 'action.failureSuggested' } },
  untested: { tone: 'miss', text: { key: 'action.untestedLower' } },
  notOwed: { tone: 'muted', text: { key: 'action.untestedLower' } },
};
const ROLE_KEYS: Readonly<Record<string, CatalogText['key']>> = { read: 'action.role.read', written: 'action.role.written', 'read-written': 'action.role.readWritten' };

/** The sheet of the use case bearing the name, computed alone when it is opened; none when no use case bears it. */
export function useCaseSheetShownOf(model: UseCaseSheetModel, name: string): UseCaseSheetScreen | undefined {
  const useCase = model.actions.find((each) => each.name === name);
  return useCase === undefined ? undefined : useCaseSheetScreenOf(useCaseSheetOf(useCase, model));
}

export function useCaseSheetScreenOf(sheet: UseCaseSheet): UseCaseSheetScreen {
  return {
    name: sheet.name,
    eyebrow: { key: 'action.dialog.eyebrow', params: { domain: domainText(sheet.domain, readableLabel) } },
    meta: sheet.constant !== undefined ? { constant: sheet.constant } : { badge: { key: 'action.toName' } },
    figures: figuresOf(sheet.figures),
    cases: sheet.cases.map(caseRowOf),
    dependencies:
      sheet.dependencies === undefined
        ? null
        : {
            summary:
              sheet.dependencies.summary === undefined
                ? null
                : {
                    covered: outagesTestedSaid(sheet.dependencies.summary),
                    said: { key: 'action.dependencySummary', params: { tested: sheet.dependencies.summary.tested, total: sheet.dependencies.summary.owed } },
                  },
            entries: sheet.dependencies.entries.map((entry) => ({
              failure: FAILURE_STATUS[entry.failure]!,
              system: entry.system,
              role: entry.role === undefined ? null : { key: ROLE_KEYS[entry.role]! },
              ops: listed(entry.ops, 'comma'),
            })),
          },
    rights: sheet.rights.map((right) => {
      const grant: CatalogText = { key: `grant.${right.mark}` };
      return {
        actor: right.actor,
        mark: right.mark,
        glyph: markGlyph(right.mark),
        ...saidOf(right.cause === undefined ? grant : catalogText('grant.withCause', { grant, cause: { key: right.cause } as CatalogText }), right.unproven),
      };
    }),
    contexts: sheet.contexts === undefined ? null : sheet.contexts.map((context) => contextOf(context, sheet.readOnly === true ? 'read' : 'write')),
    effects: sheet.effects.map((effect) => ({
      family: effect.family,
      label: effectLabelSaidOf(effect.label),
      generic: effect.generic,
      system: effect.system,
      nature: familySaidOf(effect.family),
    })),
    genericNote: sheet.genericNote ? { key: 'action.genericNote' } : null,
    undeclared:
      sheet.undeclared === undefined
        ? null
        : {
            tables: sheet.undeclared.tables.map(({ table, database }) => ({ table, database, said: { key: 'action.undeclaredTable' } })),
            calls: sheet.undeclared.calls.map(({ method, path }) => ({ route: `${method} ${path}`, said: { key: 'action.undeclaredCall' } })),
          },
    unverified: unverifiedShownOf(sheet.unverified),
  };
}

function figuresOf(figures: SheetFigures): UseCaseSheetScreen['figures'] {
  return [
    { value: String(figures.scenarios), label: { key: 'systems.stat.scenarios', params: { count: figures.scenarios } } },
    {
      value: `${figures.coveredCases} / ${figures.expectedCases}`,
      label: { key: 'events.figure.cases' },
      ...(figures.split === undefined
        ? {}
        : { split: { scored: listed(figures.split.scored, 'dots'), leftOut: { key: 'action.figure.leftOut', params: { cases: listed(figures.split.leftOut, 'comma') } } } }),
    },
    ...(figures.dependencies === undefined ? [] : [{ value: `${figures.dependencies.tested} / ${figures.dependencies.owed}`, label: { key: 'action.figure.dependencies' } as CatalogText }]),
  ];
}

function caseStatusOf(row: SheetCaseRow): StatusShown {
  if (row.status === 'notApplicableNotFound' || row.status === 'notApplicableAccess')
    return { tone: 'muted', text: { key: 'case.notApplicable' }, hint: { key: row.status === 'notApplicableNotFound' ? 'case.notApplicableHint' : 'case.notApplicableAccessHint' } };
  if (row.status === 'covered') return { tone: 'ok', text: { key: 'common.covered' } };
  if (row.status === 'observed') return { tone: 'muted', text: { key: 'action.observed' } };
  if (row.status === 'failed') return { tone: 'amb', ...writtenUnprovenSaid({ status: 'failed' }) };
  if (row.status === 'notPlayed') return { tone: 'amb', ...writtenUnprovenSaid({ status: 'notPlayed', ...(row.ways === undefined ? {} : { ways: row.ways }), ...(row.stack === undefined ? {} : { stack: row.stack }) }) };
  return { tone: 'miss', text: { key: 'common.untested' } };
}

function caseRowOf(row: SheetCaseRow): CaseRowShown {
  const label = caseSaidOf(row.kind);
  return {
    ...(row.trigger === undefined ? {} : { trigger: { name: row.trigger.name, routes: listed(row.trigger.routes, 'dots') } }),
    tone: row.tone,
    label: row.byEvent ? catalogText('action.case.withEvent', { case: label }) : label,
    status: caseStatusOf(row),
    outcomes: row.outcomes,
    facts: row.facts,
    authentications: row.authentications,
    scenarios: row.scenarios ? String(row.scenarios) : '',
  };
}

function verdictOf(verdict: ContextVerdict, access: 'read' | 'write'): VerdictShown {
  if (verdict === 'possibleLeak') return { tone: 'leak', text: { key: 'context.leak' }, hint: { key: `context.leakHint.${access}` } };
  if (verdict === 'neutralised' || verdict === 'unmeasured')
    return { tone: verdict === 'neutralised' ? 'neu' : 'unk', text: { key: `grant.${verdict}` }, hint: { key: `context.${verdict}Hint.${access}` } };
  if (verdict === 'covers') return { tone: 'ok', text: { key: 'context.covers' } };
  if (verdict === 'inconclusive') return { tone: 'unk', text: { key: 'grant.inconclusive' }, hint: { key: 'context.inconclusiveHint' } };
  if (verdict === 'role') return { tone: 'role', text: { key: 'context.role' } };
  if (verdict === 'outOfScope') return { tone: 'scope', text: { key: 'context.outOfScope' } };
  return { tone: 'unk', text: { key: `grant.${verdict}` } };
}

// Written in full, faded, so that the sheet reads the same by touch, by keyboard and on paper.
function saidOf(said: ViewText, unproven: SheetUnproven | undefined): { readonly said: ViewText; readonly faded?: true } {
  return unproven === undefined ? { said } : { said: unprovenSaid(unproven, said), faded: true };
}

function unprovenSaid(unproven: SheetUnproven, grant: ViewText): CatalogText {
  return unprovenSaidOf({ grant: 'unproven', reason: null, unproven: unproven.reason, ...(unproven.ways === undefined ? {} : { notPlayedThrough: unproven.ways }) }, grant)!;
}

function contextOf(context: SheetContext, access: 'read' | 'write'): ContextShown {
  return {
    actor: context.actor,
    roles: context.roles,
    scopes: [
      ...context.access.map((phrase) => catalogText('context.accessLimitedTo', { phrase: phraseWithNamedParameters(phrase) })),
      ...context.resourceScope.map((phrase) => catalogText('context.resource', { phrase: phraseWithNamedParameters(phrase) })),
    ],
    relation: context.relation === undefined ? null : { key: context.relation === 'inScope' ? 'context.withinScope' : 'context.beyondScope' },
    empty: context.empty === undefined ? null : context.empty === 'noRole' ? { key: 'context.noRole' } : 'dash',
    outcomes: context.outcomes.map((outcome) => {
      const verdict = verdictOf(outcome.verdict, access);
      if (outcome.unproven === undefined) return { code: outcome.code, tone: outcome.tone, verdict };
      return { code: outcome.code, tone: outcome.tone, verdict: { ...verdict, text: unprovenSaid(outcome.unproven, verdict.text) }, faded: true };
    }),
  };
}

function unverifiedShownOf(unverified: UseCaseSheet['unverified']): UseCaseSheetScreen['unverified'] {
  if (unverified === undefined) return null;
  const groups = UNVERIFIED_KINDS.filter((kind) => unverified[kind].length > 0).map((kind) => ({
    label: { key: `unverified.${kind}` } as CatalogText,
    routes: unverified[kind].map(({ method, path }) => `${method} ${path}`),
  }));
  return { title: { key: 'unverified.title', params: { count: unverifiedRoutesCountOf(unverified) } }, why: { key: 'unverified.why' }, groups };
}
