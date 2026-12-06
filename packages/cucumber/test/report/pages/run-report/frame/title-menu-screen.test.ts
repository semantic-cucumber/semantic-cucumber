import { describe, expect, it } from "vitest";
import type { MenuProject } from "../../../../../src/report/pages/run-report/frame/project-menu";
import {
  titleMenuHrefOf,
  titleMenuScreenOf,
  type TitleMenuOpening,
} from "../../../../../src/report/pages/run-report/frame/title-menu-view";

const project = (id: string, more: Partial<MenuProject> = {}): MenuProject => ({
  id,
  name: id,
  path: `/work/${id}`,
  current: false,
  ...more,
});
const served: TitleMenuOpening = {
  served: true,
  site: false,
  file: false,
  locale: "en",
};
const site: TitleMenuOpening = {
  served: false,
  site: true,
  file: false,
  locale: "en",
};
const file: TitleMenuOpening = {
  served: false,
  site: false,
  file: true,
  locale: "fr",
};
const elsewhere: TitleMenuOpening = {
  served: false,
  site: false,
  file: false,
  locale: "en",
};

const grouped: MenuProject[] = [
  project("shop-web", {
    application: "Shop",
    live: true,
    report: "/work/shop-web/report.html",
  }),
  project("orders", {
    application: "Shop",
    current: true,
    live: true,
    report: "/work/orders/report.html",
  }),
  project("ledger", { application: "Back office", stored: true }),
  project("audit", { application: "Back office", live: true }),
  project("tools", { report: "/work/tools/report.html" }),
  project("archive"),
];
const loose: MenuProject[] = [
  project("tools", { name: "tools", where: "a", current: true, live: true }),
  project("tools-b", { name: "tools", where: "b", report: "/b/tools/r.html" }),
  project("none"),
];

describe("the title menu of a report of several services", () => {
  it("lists the services, the report one pressed, each leading to its page", () => {
    expect(
      titleMenuScreenOf(
        [
          { index: 0, name: "orders" },
          { index: 1, name: "catalog" },
        ],
        grouped,
        "orders",
        served,
      ),
    ).toEqual({
      items: [
        { label: "orders", on: true, href: "../service/0", hint: null },
        { label: "catalog", on: false, href: "../service/1", hint: null },
      ],
    });
  });

  it("offers no menu with one service and one project, and lists the projects with one service", () => {
    expect({
      none: titleMenuScreenOf(
        [{ index: 0, name: "orders" }],
        [project("orders", { current: true })],
        "orders",
        served,
      ),
      projects: titleMenuScreenOf(
        [{ index: 0, name: "orders" }],
        loose,
        "tools",
        served,
      ),
    }).toEqual({
      none: null,
      projects: {
        items: [
          { label: "tools", on: true, href: null, hint: "a" },
          {
            label: "tools",
            on: false,
            href: "/projects/tools-b/#lang=en",
            hint: "b",
          },
          {
            label: "none",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
        ],
      },
    });
  });
});

describe("the projects of the title menu", () => {
  it("heads the projects by application, served", () => {
    expect(titleMenuScreenOf([], grouped, "orders", served)).toEqual({
      items: [
        { heading: "Shop" },
        {
          label: "shop-web",
          on: false,
          href: "/projects/shop-web/#lang=en",
          hint: null,
        },
        { label: "orders", on: true, href: null, hint: null },
        { heading: "Back office" },
        {
          label: "ledger",
          on: false,
          href: null,
          hint: { key: "title.noRunYet" },
        },
        {
          label: "audit",
          on: false,
          href: "/projects/audit/#lang=en",
          hint: null,
        },
        { heading: { key: "server.otherProjects" } },
        {
          label: "tools",
          on: false,
          href: "/projects/tools/#lang=en",
          hint: null,
        },
        {
          label: "archive",
          on: false,
          href: null,
          hint: { key: "title.noRunYet" },
        },
      ],
    });
  });

  it("says the projects without a page when exported, and their folders otherwise", () => {
    expect({
      site: titleMenuScreenOf([], grouped, "orders", site),
      loose: titleMenuScreenOf([], loose, "tools", served),
    }).toEqual({
      site: {
        items: [
          { heading: "Shop" },
          {
            label: "shop-web",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
          { label: "orders", on: true, href: null, hint: null },
          { heading: "Back office" },
          {
            label: "ledger",
            on: false,
            href: "../ledger/#lang=en",
            hint: null,
          },
          {
            label: "audit",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
          { heading: { key: "server.otherProjects" } },
          {
            label: "tools",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
          {
            label: "archive",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
        ],
      },
      loose: {
        items: [
          { label: "tools", on: true, href: null, hint: "a" },
          {
            label: "tools",
            on: false,
            href: "/projects/tools-b/#lang=en",
            hint: "b",
          },
          {
            label: "none",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
        ],
      },
    });
  });

  it("says a report opened elsewhere cannot lead to the others, and which have no run", () => {
    expect({
      elsewhere: titleMenuScreenOf([], grouped, "orders", elsewhere),
      file: titleMenuScreenOf([], grouped, "orders", file),
    }).toEqual({
      elsewhere: {
        items: [
          { heading: "Shop" },
          { label: "shop-web", on: false, href: null, hint: null },
          { label: "orders", on: true, href: null, hint: null },
          { heading: "Back office" },
          {
            label: "ledger",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
          {
            label: "audit",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
          { heading: { key: "server.otherProjects" } },
          { label: "tools", on: false, href: null, hint: null },
          {
            label: "archive",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
          { note: { key: "title.notServed" } },
        ],
      },
      file: {
        items: [
          { heading: "Shop" },
          {
            label: "shop-web",
            on: false,
            href: "file:///work/shop-web/report.html#lang=fr",
            hint: null,
          },
          { label: "orders", on: true, href: null, hint: null },
          { heading: "Back office" },
          {
            label: "ledger",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
          {
            label: "audit",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
          { heading: { key: "server.otherProjects" } },
          {
            label: "tools",
            on: false,
            href: "file:///work/tools/report.html#lang=fr",
            hint: null,
          },
          {
            label: "archive",
            on: false,
            href: null,
            hint: { key: "title.noRunYet" },
          },
        ],
      },
    });
  });
});

describe("where a project of the title menu leads", () => {
  it("leads by the way the report was opened, the reader language kept", () => {
    const projects = [
      project("a b", { stored: true }),
      project("live", { live: true }),
      project("written", { report: "/work/w r/report.html" }),
      project("windows", { report: "C:\\reports\\w.html" }),
      project("relative", { report: "reports/r.html", live: true }),
      project("bare"),
    ];
    const openings = {
      served,
      site,
      file,
      elsewhere,
      servedFr: { ...served, locale: "pt-BR" },
    };
    expect(
      Object.fromEntries(
        Object.entries(openings).map(([name, opening]) => [
          name,
          projects.map((choice) => titleMenuHrefOf(choice, opening)),
        ]),
      ),
    ).toEqual({
      served: [
        null,
        "/projects/live/#lang=en",
        "/projects/written/#lang=en",
        "/projects/windows/#lang=en",
        "/projects/relative/#lang=en",
        null,
      ],
      site: ["../a%20b/#lang=en", null, null, null, null, null],
      file: [
        null,
        null,
        "file:///work/w%20r/report.html#lang=fr",
        "file:///C:/reports/w.html#lang=fr",
        "file:///reports/r.html#lang=fr",
        null,
      ],
      elsewhere: [null, null, null, null, null, null],
      servedFr: [
        null,
        "/projects/live/#lang=pt-BR",
        "/projects/written/#lang=pt-BR",
        "/projects/windows/#lang=pt-BR",
        "/projects/relative/#lang=pt-BR",
        null,
      ],
    });
  });
});
