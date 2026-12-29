import type { CatalogText, ViewText } from '../../../../../support/view-text';
import type { LabelledAction } from '../../../../../model/judgements/project/front-facet';
import { actionCountLinesOf, type ActionCountLine, type CountedActions } from './action-counts';

export type LeadAction = LabelledAction;

/** An action of a page as the crossing reads it: whether a test touched it, and inside which use cases. */
export interface CrossedAction extends LeadAction {
  readonly copies: number;
  readonly touched: boolean;
  /** Absent from a run recorded before the crossing: read as none. */
  readonly useCases?: readonly string[];
}

export interface CrossedPage extends CountedActions {
  readonly useCases?: readonly string[];
  readonly actions: readonly CrossedAction[];
}

export interface UncountedOnPage {
  readonly seenOnlyDisabled?: readonly LeadAction[];
  readonly outsideScopes?: readonly (LeadAction & { readonly declared: boolean })[];
  /** The most actions one screen of the page showed in shadow roots. */
  readonly inShadow?: number;
}

export interface CrossingLead {
  readonly label: CatalogText;
  readonly hint?: CatalogText;
  readonly actions: readonly ViewText[];
}

export interface OutsideScopesLead {
  readonly label: CatalogText;
  readonly invitation: CatalogText;
  readonly actions: readonly { readonly label: ViewText; readonly declared: CatalogText | null }[];
}

/** Leads to read, never scores: the intentions crossing a page, beside the actions they leave to gestures alone. */
export interface PageCrossingScreen {
  readonly counts: readonly ActionCountLine[];
  /** None for a page whose scope held no action: the run kept no use case for it, which is not to say none crosses it. */
  readonly useCases: { readonly label: CatalogText; readonly names: readonly string[] } | null;
  readonly outsideOnly: CrossingLead | null;
  readonly untouched: CrossingLead | null;
  readonly seenOnlyDisabled: CrossingLead | null;
  readonly outsideScopes: OutsideScopesLead | null;
  readonly inShadow: CatalogText | null;
}

type LeadKey = 'front.pageCrossing.outsideOnly' | 'front.pageCrossing.untouched' | 'front.pageCrossing.seenOnlyDisabled';

export function pageCrossingOf(page: CrossedPage | undefined, labelOf: (action: LeadAction) => ViewText, uncounted: UncountedOnPage = {}): PageCrossingScreen | null {
  const outside = uncounted.outsideScopes ?? [];
  if (page === undefined && outside.length === 0) return null;
  const actions = page?.actions ?? [];
  const useCases = page?.useCases ?? [];
  const crossed = useCases.length > 0;
  const outsideOnly = actions.filter((action) => action.touched && (action.useCases ?? []).length === 0);
  const untouched = crossed ? actions.filter((action) => !action.touched) : [];
  return {
    counts: actionCountLinesOf(page),
    useCases: page === undefined ? null : { label: { key: crossed ? 'front.pageCrossing.crossedBy' : 'front.pageCrossing.noUseCase' }, names: useCases },
    outsideOnly: leadOf('front.pageCrossing.outsideOnly', outsideOnly, labelOf),
    untouched: leadOf('front.pageCrossing.untouched', untouched, labelOf),
    seenOnlyDisabled: seenOnlyDisabledLeadOf(uncounted.seenOnlyDisabled ?? [], labelOf),
    outsideScopes:
      outside.length === 0
        ? null
        : {
            label: { key: 'front.pageCrossing.outsideScopes', params: { count: outside.length } },
            invitation: { key: 'front.pageCrossing.outsideScopesInvitation' },
            actions: outside.map((action) => ({ label: labelOf(action), declared: action.declared ? { key: 'front.pageCrossing.declared' } : null })),
          },
    inShadow: (uncounted.inShadow ?? 0) > 0 ? { key: 'front.actions.inShadow', params: { count: uncounted.inShadow! } } : null,
  };
}

export function seenOnlyDisabledLeadOf(actions: readonly LeadAction[], labelOf: (action: LeadAction) => ViewText): CrossingLead | null {
  const lead = leadOf('front.pageCrossing.seenOnlyDisabled', actions, labelOf);
  return lead === null ? null : { label: lead.label, hint: { key: 'front.pageCrossing.seenOnlyDisabledHint' }, actions: lead.actions };
}

function leadOf(key: LeadKey, actions: readonly LeadAction[], labelOf: (action: LeadAction) => ViewText): CrossingLead | null {
  return actions.length === 0 ? null : { label: { key, params: { count: actions.length } }, actions: actions.map(labelOf) };
}
