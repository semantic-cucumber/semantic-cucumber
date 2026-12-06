import type { MessageKey } from '../../../../../i18n/catalogs';
import { hubStateOf } from "../../../../../workspace/sharing/hub-state";
import type { ProjectChoice } from "../../../../../workspace/registry/applications/project-choices";
import { HUB_ADDRESS } from "../../hub/hub-view";
import { projectMark } from "../../../../ui/components/project-mark";
import { catalogText, type CatalogText } from "../../../../../support/view-text";
import { ARRANGE_ADDRESS, type ArrangeView } from "./arrange-gestures";

/** The dialog as the server draws it, its texts keys of the catalog. */
export function arrangeViewOf(projects: readonly ProjectChoice[]): ArrangeView {
  const counted = (key: MessageKey): CatalogText[] =>
    projects.map((_project, index) => catalogText(key, { count: index + 1 }));
  const applications = [
    ...new Set(
      projects.flatMap((project) =>
        project.application === undefined ? [] : [project.application],
      ),
    ),
  ];
  // The repository each application's services declare: the field shows it, to change or take out.
  const hubs = Object.fromEntries(
    applications.map((application) => [
      application,
      hubStateOf(
        projects.filter((project) => project.application === application),
      ).url ?? "",
    ]),
  );
  return {
    opener: catalogText("arrange.open"),
    title: catalogText("arrange.title"),
    name: catalogText("arrange.name"),
    placeholder: catalogText("arrange.placeholder"),
    applications,
    hubLabel: catalogText("arrange.hub.label"),
    hubSave: catalogText("arrange.hub.save"),
    hubNote: catalogText("arrange.hub.note"),
    foot: catalogText("arrange.foot"),
    cancel: catalogText("arrange.cancel"),
    save: catalogText("arrange.save"),
    done: catalogText("arrange.done"),
    close: catalogText("arrange.close"),
    data: {
      address: ARRANGE_ADDRESS,
      hubAddress: HUB_ADDRESS,
      hubs,
      projects: projects.map(({ id, name, path, application }) => ({
        id,
        name,
        path,
        mark: projectMark(name, path),
        ...(application !== undefined ? { application } : {}),
      })),
      words: {
        none: catalogText("arrange.none"),
        joins: catalogText("arrange.joins", { application: "{application}" }),
        leaves: catalogText("arrange.leaves", { application: "{application}" }),
        removed: catalogText("arrange.removed", { application: "{application}" }),
        nothing: catalogText("arrange.nothing"),
        count: counted("arrange.count"),
        written: counted("arrange.written"),
        created: catalogText("arrange.created"),
        deleted: catalogText("arrange.deleted"),
        refused: catalogText("arrange.refused", {
          project: "{project}",
          reason: "{reason}",
        }),
        failed: catalogText("arrange.failed"),
        checking: catalogText("hub.checking"),
        hubSaved: counted("arrange.hub.saved"),
      },
    },
  };
}
