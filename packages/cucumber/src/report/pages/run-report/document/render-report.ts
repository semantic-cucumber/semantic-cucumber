import { DEFAULT_LOCALE, type Locale } from '../../../../i18n/locale';
import type { CheckResult } from '../../../../model/check';
import { buildReportModel, type ReportModel } from '../../../../model/judgements/project/model';
import type { RouteReading } from '../../../../model/judgements/project/route-reading';
import type { PartialRunBanner } from '../frame/partial-run-banner';
import type { SourcesChangedBanner } from '../frame/sources-changed-banner';
import { projectNameFrom } from '../../../../model/facts/project/project';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { ScenarioRun } from '../../../../model/facts/run/execution';
import type { ProjectChoice } from '../../../../workspace/registry/applications/project-choices';
import type { SequenceDiagnosis } from '../../../../model/sequence/sequence-diagnosis';
import { reportDocumentOf } from './ReportDocument';
import { reportPagePartsOf } from './report-page-parts';
import type { CrossServiceLink } from '../../../../model/facts/project/cross-service';

/**
 * The model is serialized into a `<script type="application/json">` of the page, so the page reads without a server
 * and the same render serves both the served report and the written file. Without `http` the HTTP route coverage stays
 * empty.
 */
export function renderReportV2(
  result: CheckResult,
  root?: string,
  http?: RouteReading,
  execution?: readonly ScenarioRun[],
  replayAssets?: Adapters.ReplayAssets,
  locale: Locale = DEFAULT_LOCALE,
  {
    projects = [],
    settings,
    presence,
    sequenceDiagnosis,
    sequenceDeclarationAddress,
    domainTagsAddress,
    partialRun,
    rail,
    title,
    names = root === undefined ? {} : { project: projectNameFrom(root) },
  }: Pick<
    RenderOptions,
    | 'projects'
    | 'settings'
    | 'presence'
    | 'sequenceDiagnosis'
    | 'sequenceDeclarationAddress'
    | 'domainTagsAddress'
    | 'partialRun'
    | 'rail'
    | 'title'
  > & { readonly names?: { readonly project?: string; readonly shownName?: string } } = {},
): string {
  const model = buildReportModel(result, { http, runs: execution, ...names, replayAssets });
  return renderFromModel(model, {
    locale,
    projects,
    ...(settings !== undefined ? { settings } : {}),
    ...(presence === true ? { presence } : {}),
    ...(sequenceDiagnosis !== undefined ? { sequenceDiagnosis } : {}),
    ...(sequenceDeclarationAddress !== undefined ? { sequenceDeclarationAddress } : {}),
    ...(domainTagsAddress !== undefined ? { domainTagsAddress } : {}),
    ...(partialRun !== undefined ? { partialRun } : {}),
    ...(rail !== undefined ? { rail } : {}),
    ...(title !== undefined ? { title } : {}),
  });
}

export interface ServiceRef {
  readonly index: number;
  readonly name: string;
}

export interface RenderOptions {
  readonly crossLinks?: readonly CrossServiceLink[];
  readonly services?: readonly ServiceRef[];
  /** The language the report opens in; the reader can switch to any other provided one. */
  readonly locale?: Locale;
  /** The projects of the registry its title switches between; none, the title stays a label. */
  readonly projects?: readonly ProjectChoice[];
  /** The user's settings its gear shows; absent, the gear shows the language alone. */
  readonly settings?: ReportSettings;
  /** Served by the one server: the open tab follows it — reloads after a run, waits while it is away. */
  readonly presence?: boolean;
  /** Why the Sequence view may have no diagram, read from the reader's machine: a render option, never the frozen model. */
  readonly sequenceDiagnosis?: SequenceDiagnosis;
  /** Served, where the page's "Add it" button asks for the `sequenceTrace` declaration; absent in a file, which has no button. */
  readonly sequenceDeclarationAddress?: string;
  /** Served, where a domain without an API tag asks to associate one; absent in a file, which cannot write. */
  readonly domainTagsAddress?: string;
  /** The run shown played part of the suite: the report says so above all. */
  readonly partialRun?: PartialRunBanner;
  readonly sourcesChanged?: SourcesChangedBanner;
  /** Served, the rail of the server's home (the projects, their applications, the settings): it replaces the report's own brand, project menu and gear. */
  readonly rail?: string;
  /** Served beside the rail, the name of its project at the head of its bar, apart from its tabs. */
  readonly title?: string;
  /** Served, the branch of the run shown, which its frozen model does not name. */
  readonly branch?: string;
}

/** What the gear of the report shows of the user's settings. */
export interface ReportSettings {
  readonly file: string;
  readonly port: number;
}

/** Renders an already-built model: the cross-service mode reads models from files, not a live analysis. */
export function renderFromModel(model: ReportModel, options: RenderOptions = {}): string {
  return reportDocumentOf(reportPagePartsOf(model, options));
}

export { withFailuresNamed } from './upgraded-model';
