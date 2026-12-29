import type { Locale } from '../../../../i18n/locale';
import { isStoredProjectPath } from "../../../../workspace/registry/identity/project-identity";
import { clonesByProject } from "../../../../workspace/registry/identity/project-clones";
import {
  applicationGroups,
  type ApplicationGroup,
} from "../../../../workspace/registry/applications/application-groups";
import { playedLast, type ProjectChoice } from "../../../../workspace/registry/applications/project-choices";
import { localDateTime } from "../../../../workspace/registry/local-date-time";
import type { GroupingHint } from "../../../../model/judgements/application/application-exchanges";
import { distinguishingFolders } from "./project-folders";
import { projectMark } from "../../../ui/components/project-mark";
import { shortNamesOf } from "../../../ui/text/project-short-names";
import { applicationHref, projectHref } from "../page-addresses";
import { catalogText, type CatalogText } from "../../../../support/view-text";

export interface RailMark {
  readonly letters: string;
  readonly hue: number;
}

export interface RailEntry {
  readonly name: string;
  readonly mark: RailMark;
  readonly said: string;
  readonly folder: string | null;
  /** None for a project of several clones, each telling its own. */
  readonly run: CatalogText | null;
  readonly running: boolean;
  readonly front: CatalogText | null;
  readonly href: string | null;
  readonly state: "" | "current" | "disabled";
  /** The folders that hold it, when there are several; its own entry leads to the one played last. */
  readonly clones: readonly RailClone[];
}

export type RailClone = Pick<RailEntry, "folder" | "said" | "run" | "running" | "href" | "state">;

export interface RailApplication {
  readonly name: string;
  readonly href: string;
  readonly count: CatalogText;
  readonly fold: CatalogText;
  readonly shown: boolean;
  readonly current: boolean;
}

export interface RailGroup {
  readonly heading: CatalogText | null;
  readonly application: RailApplication | null;
  readonly projects: readonly RailEntry[];
}

/** What the grouping line hands the dialog: its application, the projects ticked and all of them, and why. */
export interface RailHintOpening {
  readonly application: string;
  readonly ticked: readonly string[];
  readonly members: readonly string[];
  readonly reason: CatalogText;
}

export interface RailHint {
  readonly text: CatalogText;
  readonly go: CatalogText;
  readonly no: CatalogText;
  readonly opening: RailHintOpening;
}

/** What the rail shows, its texts keys of the catalog: the page says them in its language. */
export interface RailView {
  readonly groups: readonly RailGroup[];
  readonly hint: RailHint | null;
}

/** What the rail adds on some pages: the application shown, a grouping to offer. */
export interface RailOptions {
  readonly currentApplication?: string;
  readonly hint?: GroupingHint;
  /** Beside a project's report, the rail starts hidden: the report needs the width. */
  readonly besideReport?: true;
}

/** How the rail names its projects: the name it shows, the folder telling namesakes apart. */
interface RailNaming {
  readonly shortNames: ReadonlyMap<string, string>;
  readonly folders: ReadonlyMap<string, string>;
}

/** The events, and the routes, the grouping line names before it stops: it lists the projects, they are the reason. */
const NAMED_LINKS = 2;

export function railViewOf(
  projects: readonly ProjectChoice[],
  locale: Locale,
  { currentApplication, hint }: RailOptions = {},
): RailView {
  const naming: RailNaming = {
    shortNames: shortNamesOf(projects),
    folders: distinguishingFolders(projects),
  };
  const groups = applicationGroups(underOneApplication(projects));
  const named = groups.some((group) => group.application !== undefined);
  const firstApplication = groups.findIndex(
    (group) => group.application !== undefined,
  );
  return {
    groups: groups.map((group, index) => ({
      heading: railHeadingOf(group, index === firstApplication, named),
      application:
        group.application === undefined
          ? null
          : railApplicationOf(group, group.application, currentApplication),
      projects: clonesByProject(group.projects).map((clones) =>
        clones.length === 1
          ? railEntryOf(clones[0]!, naming)
          : railEntryOfClones(clones, naming),
      ),
    })),
    hint:
      hint === undefined
        ? null
        : railHintOf(hint, projects, naming, locale),
  };
}

function railHeadingOf(
  group: ApplicationGroup<ProjectChoice>,
  firstApplication: boolean,
  named: boolean,
): CatalogText | null {
  if (group.application === undefined)
    return catalogText(named ? "server.otherProjects" : "server.projects");
  return firstApplication ? catalogText("server.applications") : null;
}

function railApplicationOf(
  group: ApplicationGroup<ProjectChoice>,
  application: string,
  currentApplication: string | undefined,
): RailApplication {
  const shownByPage = application === currentApplication;
  return {
    name: application,
    href: applicationHref(application),
    count: catalogText("server.applicationProjects", {
      count: clonesByProject(group.projects).length,
    }),
    fold: catalogText("server.fold", { application }),
    shown: shownByPage,
    current: shownByPage || group.projects.some((project) => project.current),
  };
}

// A branch may not declare the application yet: a project stands under one heading, with all its clones.
function underOneApplication(
  projects: readonly ProjectChoice[],
): readonly ProjectChoice[] {
  const applications = new Map(
    clonesByProject(projects).flatMap((clones) => {
      const { application } =
        playedLast(clones.filter((clone) => clone.application !== undefined)) ??
        {};
      return application === undefined
        ? []
        : clones.map(({ path }) => [path, application] as const);
    }),
  );
  return projects.map((project) => {
    const application = applications.get(project.path);
    return application === undefined ? project : { ...project, application };
  });
}

function railEntryOfClones(
  clones: readonly ProjectChoice[],
  naming: RailNaming,
): RailEntry {
  const latest = playedLast(clones)!;
  const shown = clones.find((clone) => clone.current);
  // A branch may give the project another name: its folders are told apart whatever each clone calls it.
  const folders = distinguishingFolders(
    clones.map(({ path }) => ({ path, name: latest.name })),
  );
  return {
    ...railEntryOf(latest, naming),
    mark: projectMark(latest.name, (shown ?? latest).path),
    folder: null,
    run: null,
    running: false,
    ...(shown === undefined ? {} : { state: "current" }),
    clones: clones.map((clone) => {
      const { said, run, running, href, state } = railEntryOf(clone, naming);
      return {
        folder: folders.get(clone.path) ?? clone.path,
        said,
        run,
        running,
        href,
        state,
      };
    }),
  };
}

function railEntryOf(
  project: ProjectChoice,
  { shortNames, folders }: RailNaming,
): RailEntry {
  const name = shortNames.get(project.path) ?? project.name;
  const href = projectHref(project) ?? null;
  return {
    name,
    mark: projectMark(project.name, project.path),
    said: isStoredProjectPath(project.path)
      ? project.name
      : name === project.name
        ? project.path
        : `${project.name} — ${project.path}`,
    folder: folders.get(project.path) ?? null,
    run:
      project.running === true
        ? catalogText("splash.railRunning")
        : project.lastRun === undefined
          ? catalogText("splash.noRunYet")
          : catalogText("splash.lastRun", {
              date: localDateTime(project.lastRun),
            }),
    running: project.running === true,
    front: project.front === true ? catalogText("server.front") : null,
    href,
    state: project.current ? "current" : href === null ? "disabled" : "",
    clones: [],
  };
}

function linkKindOf(hint: GroupingHint): "events" | "calls" | "both" {
  if (hint.routes.length === 0) return "events";
  return hint.events.length === 0 ? "calls" : "both";
}

function namedLinks(names: readonly string[]): string {
  return (
    names.length > NAMED_LINKS ? [...names.slice(0, NAMED_LINKS), "…"] : names
  ).join(", ");
}

/**
 * Projects that exchange events or call each other, some in no application: the rail offers in one line to
 * group them, the dialog opening with them ticked and the reason said.
 */
function railHintOf(
  hint: GroupingHint,
  projects: readonly ProjectChoice[],
  { shortNames, folders }: RailNaming,
  locale: Locale,
): RailHint {
  const members = hint.projects.flatMap(
    (projectPath) =>
      projects.find((project) => project.path === projectPath) ?? [],
  );
  const saidName = (project: ProjectChoice): string => {
    const shown = shortNames.get(project.path) ?? project.name;
    const folder = folders.get(project.path);
    return folder === undefined ? shown : `${shown} (${folder})`;
  };
  const namesakesLeft = members.some(
    (project) =>
      project.application === undefined && !hint.ticked.includes(project.path),
  );
  const exchanges = catalogText(`exchange.links.${linkKindOf(hint)}`, {
    events: namedLinks(hint.events),
    routes: namedLinks(hint.routes),
  });
  const said = {
    projects: new Intl.ListFormat(locale, { type: "conjunction" }).format(
      members.map(saidName),
    ),
    exchanges,
  };
  return {
    text: catalogText("exchange.hint", { count: members.length }),
    go: catalogText("exchange.hint.go"),
    no: catalogText("exchange.hint.no"),
    opening: {
      application: hint.application ?? "",
      ticked: members
        .filter((project) => hint.ticked.includes(project.path))
        .map((project) => project.id),
      members: members.map((project) => project.id),
      reason: catalogText(
        namesakesLeft
          ? "exchange.hint.reason.namesakes"
          : "exchange.hint.reason",
        said,
      ),
    },
  };
}
