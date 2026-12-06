import type { ViewText, CatalogText } from "../../../../support/view-text";
import type { MenuProject } from "./project-menu";

/** A service of a report of several, as the title's menu lists it. */
export interface MenuService {
  readonly index: number;
  readonly name: string;
}

/** How the report was opened: what decides where a project of the menu leads. */
export interface TitleMenuOpening {
  readonly served: boolean;
  readonly site: boolean;
  readonly file: boolean;
  readonly locale: string;
}

export interface TitleMenuHeading {
  readonly heading: ViewText;
}

export interface TitleMenuEntry {
  readonly label: string;
  readonly on: boolean;
  readonly href: string | null;
  readonly hint: ViewText | null;
}

export interface TitleMenuNote {
  readonly note: CatalogText;
}

export type TitleMenuItem = TitleMenuHeading | TitleMenuEntry | TitleMenuNote;

/** What the title's menu shows, in its order. */
export interface TitleMenuScreen {
  readonly items: readonly TitleMenuItem[];
}

/** Where a project of the menu opens: served, by its route; exported, beside this page; written, by its report file. */
export function titleMenuHrefOf(
  project: MenuProject,
  opening: TitleMenuOpening,
): string | null {
  const keep = "#lang=" + encodeURIComponent(opening.locale);
  if (opening.site)
    return project.stored === true
      ? "../" + encodeURIComponent(project.id) + "/" + keep
      : null;
  if (
    project.report === undefined &&
    !(opening.served && project.live === true)
  )
    return null;
  if (opening.served)
    return "/projects/" + encodeURIComponent(project.id) + "/" + keep;
  // A browser refuses a file:// link from a page it got over http: only a report opened as a file links to another.
  if (!opening.file || project.report === undefined) return null;
  const file = project.report.replace(/\\/g, "/");
  return "file://" + encodeURI(file.startsWith("/") ? file : "/" + file) + keep;
}

/**
 * The title's menu: the services of a report of several, else the projects of the registry grouped by application in
 * the rail's order. One entry only, no menu: a menu of one would lie about the interaction.
 */
export function titleMenuScreenOf(
  services: readonly MenuService[],
  projects: readonly MenuProject[],
  reportProject: string | undefined,
  opening: TitleMenuOpening,
): TitleMenuScreen | null {
  if (services.length > 1)
    return {
      items: services.map((service) => ({
        label: service.name,
        on: service.name === reportProject,
        href: "../service/" + service.index,
        hint: null,
      })),
    };
  if (projects.length < 2) return null;
  const grouped = projects.some((project) => project.application !== undefined);
  // Neither the server's routes nor a file's links: the other projects are listed, none can be opened from here.
  const unreachable = !opening.served && !opening.site && !opening.file;
  const items: TitleMenuItem[] = [];
  projects.forEach((project, index) => {
    if (
      grouped &&
      (index === 0 || projects[index - 1]!.application !== project.application)
    )
      items.push({
        heading:
          project.application !== undefined
            ? project.application
            : { key: "server.otherProjects" },
      });
    const href = project.current ? null : titleMenuHrefOf(project, opening);
    const noRunYet =
      !project.current &&
      (unreachable ? project.report === undefined : href === null);
    items.push({
      label: project.name,
      on: project.current,
      href,
      hint: noRunYet
        ? { key: "title.noRunYet" }
        : project.where !== undefined && project.where !== ""
          ? project.where
          : null,
    });
  });
  if (unreachable) items.push({ note: { key: "title.notServed" } });
  return { items };
}
