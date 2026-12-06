import type { ProjectMark } from '../../../../ui/components/project-mark';
import type { CatalogText } from '../../../../../support/view-text';

/** The address the dialog writes to: the hub's. */
export const ARRANGE_ADDRESS = '/__semantic-cucumber/applications';

/** Said to the page once the dialog is offered: a page drawn before the rail is taken over waits for it. */
export const ARRANGE_OFFERED_EVENT = 'semantic-cucumber:arrange';

/** The command the dialog lends the page, through its bridge. */
export const ARRANGE_COMMAND = 'arrange';

/** A project as the dialog's script reads it. */
export interface ArrangeProject {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly mark: ProjectMark;
  readonly application?: string;
}

/** The wordings the script fills, their parameters kept between braces; the counted ones said for 1 to N. */
export interface ArrangeWords {
  readonly none: string;
  readonly joins: string;
  readonly leaves: string;
  readonly removed: string;
  readonly nothing: string;
  readonly count: readonly string[];
  readonly written: readonly string[];
  readonly created: string;
  readonly deleted: string;
  readonly refused: string;
  readonly failed: string;
  readonly checking: string;
  readonly hubSaved: readonly string[];
}

/** The words of the dialog as its view holds them: keys of the catalog, the parameters the dialog fills kept between braces. */
export type ArrangeWordKeys = {
  readonly [Word in keyof ArrangeWords]: ArrangeWords[Word] extends string ? CatalogText : readonly CatalogText[];
};

/** What the dialog reads, its words as the view holds them or as the reader reads them. */
interface ArrangeFacts<Words> {
  readonly address: string;
  readonly hubAddress: string;
  readonly hubs: Readonly<Record<string, string>>;
  readonly projects: readonly ArrangeProject[];
  readonly words: Words;
}

/** What the dialog's gestures read, its words said. */
export type ArrangeData = ArrangeFacts<ArrangeWords>;

/** What the server draws of the dialog, and what its gestures read. */
export interface ArrangeView {
  readonly opener: CatalogText;
  readonly title: CatalogText;
  readonly name: CatalogText;
  readonly placeholder: CatalogText;
  readonly applications: readonly string[];
  readonly hubLabel: CatalogText;
  readonly hubSave: CatalogText;
  readonly hubNote: CatalogText;
  readonly foot: CatalogText;
  readonly cancel: CatalogText;
  readonly save: CatalogText;
  readonly done: CatalogText;
  readonly close: CatalogText;
  readonly data: ArrangeFacts<ArrangeWordKeys>;
}

/** The dialog as it opens: the name, the projects ticked, why, and the repository of the application. */
export interface ArrangeOpening {
  readonly name: string;
  readonly checked: Readonly<Record<string, boolean>>;
  readonly suggest: string | null;
  readonly hub: string | null;
}

export interface ArrangeNote {
  readonly tone: 'now' | 'out' | 'move' | 'in';
  readonly text: string;
}

export interface ArrangeRow {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly mark: ProjectMark;
  readonly on: boolean;
  readonly note: ArrangeNote | null;
}

export interface ArrangeGroup {
  readonly heading: string;
  readonly rows: readonly ArrangeRow[];
}

/** The list of the dialog and what saving it would do. */
export interface ArrangeScreen {
  readonly groups: readonly ArrangeGroup[];
  readonly count: string;
  readonly saveDisabled: boolean;
}

/** A file the server wrote, as it answers. */
export interface WrittenFile {
  readonly project: string;
  readonly file: string;
  readonly outcome: string;
  readonly from?: string;
  readonly to?: string;
}

export interface WrittenFileShown {
  readonly project: string;
  readonly file: string;
  readonly outcome: string | null;
  readonly removed: string | null;
  readonly added: string | null;
}

export interface ArrangeWritten {
  readonly said: string;
  readonly files: readonly WrittenFileShown[];
}

/** The server's answer on a repository: accepted or not and what it said, or nothing when it did not answer. */
export interface HubAnswer {
  readonly ok: boolean;
  readonly body: {
    readonly written?: readonly unknown[];
    readonly said?: string;
  };
}

export interface HubAnswerShown {
  readonly text: string;
  readonly tone: 'ok' | 'ko' | null;
}

/** A wording the script fills: each `{name}` its value when there is one, kept as is otherwise. */
function filledWording(wording: string, values: Readonly<Record<string, unknown>>): string {
  return wording.replace(/\{(\w+)\}/g, (whole, name: string) => (values[name] === undefined ? whole : String(values[name])));
}

export function arrangeOpeningOf(data: ArrangeData, application?: string, ticked?: readonly string[], reason?: string): ArrangeOpening {
  const checked: Record<string, boolean> = {};
  for (const project of data.projects) checked[project.id] = Boolean(application) && project.application === application;
  for (const id of ticked ?? []) checked[id] = true;
  return {
    name: application || '',
    checked,
    suggest: reason ? reason : null,
    hub: !application || data.hubs[application] === undefined ? null : data.hubs[application]!,
  };
}

export function arrangeCheckedAfterNaming(data: ArrangeData, checked: Readonly<Record<string, boolean>>, name: string): Record<string, boolean> {
  const chosen = name.trim();
  const after = { ...checked };
  for (const project of data.projects) if (project.application) after[project.id] = project.application === chosen;
  return after;
}

/** The list of the dialog: each project under its application, the chosen one first, and what saving would do to it. */
export function arrangeScreenOf(data: ArrangeData, name: string, checked: Readonly<Record<string, boolean>>): ArrangeScreen {
  const chosen = name.trim();
  const words = data.words;
  const targetOf = (project: ArrangeProject): string | undefined =>
    checked[project.id] && chosen ? chosen : project.application === chosen ? undefined : project.application;
  const noteOf = (project: ArrangeProject): ArrangeNote | null => {
    const target = targetOf(project);
    if (target === project.application) return project.application ? { tone: 'now', text: project.application } : null;
    if (target === undefined)
      return {
        tone: 'out',
        text: filledWording(words.removed, {
          application: project.application,
        }),
      };
    if (project.application)
      return {
        tone: 'move',
        text: filledWording(words.leaves, { application: project.application }),
      };
    return {
      tone: 'in',
      text: filledWording(words.joins, { application: target }),
    };
  };
  const applications: string[] = [];
  for (const project of data.projects) if (project.application && !applications.includes(project.application)) applications.push(project.application);
  const order: (string | null)[] = [...(applications.includes(chosen) ? [chosen] : []), null, ...applications.filter((application) => application !== chosen)];
  const groups = order.flatMap((group) => {
    const members = data.projects.filter((project) => (project.application || null) === group);
    if (members.length === 0) return [];
    const rows = members.map((project) => ({
      id: project.id,
      name: project.name,
      path: project.path,
      mark: project.mark,
      on: checked[project.id] === true,
      note: noteOf(project),
    }));
    return [{ heading: group === null ? words.none : group, rows }];
  });
  const changes = data.projects.filter((project) => targetOf(project) !== project.application).length;
  return {
    groups,
    count: changes === 0 ? words.nothing : words.count[changes - 1]!,
    saveDisabled: changes === 0,
  };
}

export function arrangeWrittenOf(files: readonly WrittenFile[], words: ArrangeWords): ArrangeWritten {
  return {
    said: words.written[files.length - 1]!,
    files: files.map((file) => ({
      project: file.project,
      file: file.file,
      outcome: file.outcome === 'changed' ? null : file.outcome === 'created' ? words.created : words.deleted,
      removed: file.from ? '-  "application": ' + JSON.stringify(file.from) : null,
      added: file.to ? '+  "application": ' + JSON.stringify(file.to) : null,
    })),
  };
}

export function arrangeRefusalOf(answer: string, words: ArrangeWords): string {
  try {
    const refusal = JSON.parse(answer) as Record<string, unknown> | null;
    if (refusal && refusal.project) return filledWording(words.refused, refusal);
  } catch {
    // Not JSON: the server did not say which project it refused.
  }
  return words.failed;
}

export function hubAnswerOf(answer: HubAnswer | null, words: ArrangeWords): HubAnswerShown {
  if (answer === null) return { text: words.failed, tone: null };
  if (answer.ok)
    return {
      text: words.hubSaved[(answer.body.written ?? []).length - 1]!,
      tone: 'ok',
    };
  return { text: answer.body.said || words.failed, tone: 'ko' };
}

/** The dialog's facts, its words said in the reader's language: what its gestures read. */
export function arrangeDataTranslated(data: ArrangeView['data'], translate: (text: CatalogText) => string): ArrangeData {
  const words = Object.fromEntries(
    Object.entries(data.words).map(([word, text]) => [word, Array.isArray(text) ? text.map(translate) : translate(text as CatalogText)]),
  ) as unknown as ArrangeWords;
  return { ...data, words };
}
