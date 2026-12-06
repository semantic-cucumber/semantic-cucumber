import { describe, expect, it } from "vitest";
import type { ProjectChoice } from "../../../../../src/workspace/registry/applications/project-choices";
import { railViewOf as railViewInKeys, type RailOptions, type RailView } from "../../../../../src/report/pages/shared/rail/rail-view";
import { inEnglish } from "../../run-report/back/home/in-english";

process.env.TZ = "UTC";
/** The rail's view as an English reader reads its texts. */
const railViewOf = (...view: Parameters<typeof railViewInKeys>): RailView => inEnglish(railViewInKeys(...view)) as RailView;
const project = (
  id: string,
  more: Partial<ProjectChoice> = {},
): ProjectChoice => ({
  id,
  name: id,
  path: `/work/${id}`,
  current: false,
  ...more,
});

const loose: ProjectChoice[] = [
  project("orders", {
    current: true,
    live: true,
    lastRun: "2026-10-29T08:15:00Z",
  }),
  project("catalog", {
    live: true,
    running: true,
    lastRun: "2026-10-28T10:00:00Z",
  }),
  project("ledger", {
    stored: true,
    path: "store:ledger",
    lastRun: "2026-10-20T10:00:00Z",
  }),
  project("billing", {
    report: "/work/billing/report.html",
    lastRun: "2026-10-01T09:05:00Z",
  }),
  project("archive"),
  project("shop-web", { live: true, front: true }),
  project("", { name: "unregistered", path: "/work/unregistered" }),
];
const grouped: ProjectChoice[] = [
  project("tools", { live: true }),
  project("ledger", {
    stored: true,
    path: "store:ledger",
    application: "Back office",
    lastRun: "2026-10-30T10:00:00Z",
  }),
  project("orders", {
    current: true,
    live: true,
    application: "Shop",
    lastRun: "2026-10-29T08:15:00Z",
  }),
  project("shop-web", { live: true, front: true, application: "Shop" }),
  project("audit", { live: true, application: "Back office" }),
  project("catalog", { live: true, application: "Shop" }),
  project("stock", {
    live: true,
    application: "Stock",
    lastRun: "2026-10-30T10:00:00Z",
  }),
  project("archive"),
];
const namesakes: ProjectChoice[] = [
  project("stock-a", { name: "@acme/stock", live: true }),
  project("stock-b", {
    name: "@other/stock",
    path: "/work/x/stock",
    live: true,
  }),
  project("orders", { name: "@acme/orders", live: true }),
  project("tools-a", { name: "tools", path: "/a/clone/tools", live: true }),
  project("tools-b", { name: "tools", path: "/b/clone/tools", live: true }),
  project("tools-c", { name: "tools", path: "/c/one/tools", live: true }),
  project("web-a", { name: "web", path: "/x/front/web", live: true }),
  project("web-b", { name: "web", path: "/y/back/site", live: true }),
];

describe("the groups of the rail", () => {
  it("lists the projects under one heading when no application is declared", () => {
    expect(
      railViewOf(loose, "en").groups.map(
        ({ heading, application, projects }) => ({
          heading,
          application,
          names: projects.map((entry) => entry.name),
        }),
      ),
    ).toEqual([
      {
        heading: "My projects",
        application: null,
        names: [
          "orders",
          "catalog",
          "ledger",
          "billing",
          "archive",
          "shop-web",
          "unregistered",
        ],
      },
    ]);
  });

  it("groups the projects by application, headed, the projects of none last", () => {
    expect(
      railViewOf(grouped, "en").groups.map(
        ({ heading, application, projects }) => ({
          heading,
          application,
          names: projects.map((entry) => entry.name),
        }),
      ),
    ).toEqual([
      {
        heading: "Applications",
        application: {
          name: "Shop",
          href: "/applications/Shop/",
          count: "3 projects",
          fold: "Fold or unfold Shop",
          shown: false,
          current: true,
        },
        names: ["shop-web", "orders", "catalog"],
      },
      {
        heading: null,
        application: {
          name: "Back office",
          href: "/applications/Back%20office/",
          count: "2 projects",
          fold: "Fold or unfold Back office",
          shown: false,
          current: false,
        },
        names: ["ledger", "audit"],
      },
      {
        heading: null,
        application: {
          name: "Stock",
          href: "/applications/Stock/",
          count: "1 project",
          fold: "Fold or unfold Stock",
          shown: false,
          current: false,
        },
        names: ["stock"],
      },
      {
        heading: "Other projects",
        application: null,
        names: ["tools", "archive"],
      },
    ]);
  });

  it("marks the application the page shows, and the one of the current project", () => {
    const shownApplication = railViewOf(
      grouped.map((choice) => ({ ...choice, current: false })),
      "en",
      { currentApplication: "Back office" },
    );
    const both = railViewOf(grouped, "en", {
      currentApplication: "Stock",
    });
    const flags = (view: ReturnType<typeof railViewOf>) =>
      view.groups.map((group) =>
        group.application === null
          ? null
          : {
              name: group.application.name,
              shown: group.application.shown,
              current: group.application.current,
            },
      );
    expect({
      shownApplication: flags(shownApplication),
      both: flags(both),
    }).toEqual({
      shownApplication: [
        { name: "Back office", shown: true, current: true },
        { name: "Stock", shown: false, current: false },
        { name: "Shop", shown: false, current: false },
        null,
      ],
      both: [
        { name: "Shop", shown: false, current: true },
        { name: "Back office", shown: false, current: false },
        { name: "Stock", shown: true, current: true },
        null,
      ],
    });
  });

  it("lists nothing without a project", () => {
    expect(railViewOf([], "en")).toEqual({ groups: [], hint: null });
  });
});

describe("an entry of the rail", () => {
  it("says each project: its name, mark, hover, run, front, address and state", () => {
    expect(
      railViewOf(loose, "en").groups.flatMap(
        (group) => group.projects,
      ),
    ).toEqual([
      {
        name: "orders",
        mark: { letters: "OR", hue: 60 },
        said: "/work/orders",
        folder: null,
        run: "last run 2026-10-29 08:15",
        running: false,
        front: null,
        href: "/projects/orders/home",
        state: "current",
      },
      {
        name: "catalog",
        mark: { letters: "CA", hue: 170 },
        said: "/work/catalog",
        folder: null,
        run: "tests running…",
        running: true,
        front: null,
        href: "/projects/catalog/home",
        state: "",
      },
      {
        name: "ledger",
        mark: { letters: "LE", hue: 274 },
        said: "ledger",
        folder: null,
        run: "last run 2026-10-20 10:00",
        running: false,
        front: null,
        href: "/projects/ledger/home",
        state: "",
      },
      {
        name: "billing",
        mark: { letters: "BI", hue: 116 },
        said: "/work/billing",
        folder: null,
        run: "last run 2026-10-01 09:05",
        running: false,
        front: null,
        href: "/projects/billing/",
        state: "",
      },
      {
        name: "archive",
        mark: { letters: "AR", hue: 267 },
        said: "/work/archive",
        folder: null,
        run: "no run yet",
        running: false,
        front: null,
        href: null,
        state: "disabled",
      },
      {
        name: "shop-web",
        mark: { letters: "SW", hue: 308 },
        said: "/work/shop-web",
        folder: null,
        run: "no run yet",
        running: false,
        front: "front: where the users of its application come in",
        href: "/projects/shop-web/home",
        state: "",
      },
      {
        name: "unregistered",
        mark: { letters: "UN", hue: 178 },
        said: "/work/unregistered",
        folder: null,
        run: "no run yet",
        running: false,
        front: null,
        href: null,
        state: "disabled",
      },
    ]);
  });

  it("cuts the npm scope off a name unless two names would read the same, and tells namesakes apart by their folders", () => {
    expect(
      railViewOf(namesakes, "en").groups.flatMap((group) =>
        group.projects.map(({ name, mark, said, folder }) => ({
          name,
          letters: mark.letters,
          said,
          folder,
        })),
      ),
    ).toEqual([
      {
        name: "@acme/stock",
        letters: "ST",
        said: "/work/stock-a",
        folder: null,
      },
      {
        name: "@other/stock",
        letters: "ST",
        said: "/work/x/stock",
        folder: null,
      },
      {
        name: "orders",
        letters: "OR",
        said: "@acme/orders — /work/orders",
        folder: null,
      },
      {
        name: "tools",
        letters: "TO",
        said: "/a/clone/tools",
        folder: "a/clone",
      },
      {
        name: "tools",
        letters: "TO",
        said: "/b/clone/tools",
        folder: "b/clone",
      },
      { name: "tools", letters: "TO", said: "/c/one/tools", folder: "c/one" },
      { name: "web", letters: "WE", said: "/x/front/web", folder: "web" },
      { name: "web", letters: "WE", said: "/y/back/site", folder: "site" },
    ]);
  });

  it("reads the letters of a mark off the words of its name", () => {
    const names = [
      "shop-orders",
      "@demo-shop/orders",
      "a",
      "my big_project 2",
      "--",
      "élan vital",
      "x1",
    ];
    expect(
      railViewOf(
        names.map((name, index) =>
          project(`p${index}`, { name, path: `/m/${index}` }),
        ),
        "en",
      ).groups.flatMap((group) =>
        group.projects.map((entry) => entry.mark.letters),
      ),
    ).toEqual(["SO", "OR", "A", "M2", "?", "ÉV", "X1"]);
  });

  it("draws the hue of a mark from the project path", () => {
    const paths = ["/work/orders", "/work/catalog", "store:ledger", "", "/é"];
    expect(
      railViewOf(
        paths.map((path, index) =>
          project(`p${index}`, { name: `name${index}`, path }),
        ),
        "en",
      ).groups.flatMap((group) =>
        group.projects.map((entry) => entry.mark.hue),
      ),
    ).toEqual([60, 170, 274, 0, 250]);
  });
});

describe("the line offering to group projects", () => {
  const hintOf = (
    choices: readonly ProjectChoice[],
    hint: RailOptions["hint"],
  ) => railViewOf(choices, "en", { hint }).hint;

  it("offers nothing without a grouping to offer", () => {
    expect(hintOf(grouped, undefined)).toEqual(null);
  });

  it("names the projects that exchange events, the ones to tick, and why", () => {
    expect(
      hintOf(grouped, {
        projects: [
          "/work/tools",
          "/work/archive",
          "/work/unknown",
          "/work/orders",
        ],
        ticked: ["/work/tools"],
        events: ["OrderPlaced"],
        routes: [],
      }),
    ).toEqual({
      text: "3 projects talk to each other:",
      go: "group them?",
      no: "no, they stay apart",
      opening: {
        application: "",
        ticked: ["tools"],
        members: ["tools", "archive", "orders"],
        reason:
          "tools, archive, and orders exchange OrderPlaced. A project another one is named like is not ticked: say which one belongs.",
      },
    });
  });

  it("names the routes they call, the first two, then an ellipsis", () => {
    expect(
      hintOf(grouped, {
        projects: ["/work/tools", "/work/archive"],
        ticked: ["/work/tools", "/work/archive"],
        events: [],
        routes: ["GET /a", "POST /b", "PUT /c"],
        application: "Shop",
      }),
    ).toEqual({
      text: "2 projects talk to each other:",
      go: "group them?",
      no: "no, they stay apart",
      opening: {
        application: "Shop",
        ticked: ["tools", "archive"],
        members: ["tools", "archive"],
        reason:
          "tools and archive call each other on GET /a, POST /b, …: ticked for you. Uncheck what does not belong together.",
      },
    });
  });

  it("says both kinds of link, and that a namesake is left unticked", () => {
    expect(
      hintOf(namesakes, {
        projects: ["/a/clone/tools", "/b/clone/tools", "/work/x/stock"],
        ticked: ["/work/x/stock"],
        events: ["A", "B", "C"],
        routes: ["GET /a"],
      }),
    ).toEqual({
      text: "3 projects talk to each other:",
      go: "group them?",
      no: "no, they stay apart",
      opening: {
        application: "",
        ticked: ["stock-b"],
        members: ["tools-a", "tools-b", "stock-b"],
        reason:
          "tools (a/clone), tools (b/clone), and @other/stock exchange A, B, … and call each other on GET /a. A project another one is named like is not ticked: say which one belongs.",
      },
    });
  });

  it("says the events when the projects exchange none and call nothing", () => {
    expect(
      hintOf(loose, {
        projects: ["/work/billing"],
        ticked: [],
        events: [],
        routes: [],
      }),
    ).toEqual({
      text: "1 projects talk to each other:",
      go: "group them?",
      no: "no, they stay apart",
      opening: {
        application: "",
        ticked: [],
        members: ["billing"],
        reason:
          "billing exchange . A project another one is named like is not ticked: say which one belongs.",
      },
    });
  });
});
