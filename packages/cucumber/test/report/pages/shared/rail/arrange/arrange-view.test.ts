import { describe, expect, it } from "vitest";
import type { ProjectChoice } from "../../../../../../src/workspace/registry/applications/project-choices";
import {
  arrangeCheckedAfterNaming,
  arrangeOpeningOf,
  arrangeRefusalOf,
  arrangeScreenOf,
  arrangeWrittenOf,
  hubAnswerOf,
  type ArrangeData,
  type ArrangeWords,
} from "../../../../../../src/report/pages/shared/rail/arrange/arrange-gestures";
import { arrangeViewOf } from "../../../../../../src/report/pages/shared/rail/arrange/arrange-view";
import { inEnglish } from "../../../run-report/back/home/in-english";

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

const words: ArrangeWords = {
  none: "No application",
  joins: "joins {application}",
  leaves: "leaves {application}",
  removed: "leaves {application}, for none",
  nothing: "No file to change.",
  count: [
    "1 file to change.",
    "2 files to change.",
    "3 files to change.",
    "4 files to change.",
    "5 files to change.",
  ],
  written: [
    "1 file changed.",
    "2 files changed.",
    "3 files changed.",
    "4 files changed.",
    "5 files changed.",
  ],
  created: "(created)",
  deleted: "(deleted)",
  refused: "Nothing was written — {project}: {reason}",
  failed: "The server did not answer.",
  checking: "Checking…",
  hubSaved: [
    "Saved: 1 file.",
    "Saved: 2 files.",
    "Saved: 3 files.",
    "Saved: 4 files.",
    "Saved: 5 files.",
  ],
};
const mark = { letters: "XX", hue: 1 };
const data: ArrangeData = {
  address: "/arrange",
  hubAddress: "/hub",
  hubs: { Shop: "git@x:shop.git", "Back office": "" },
  projects: [
    { id: "tools", name: "tools", path: "/work/tools", mark },
    {
      id: "orders",
      name: "orders",
      path: "/work/orders",
      mark,
      application: "Shop",
    },
    {
      id: "ledger",
      name: "ledger",
      path: "/work/ledger",
      mark,
      application: "Back office",
    },
    { id: "web", name: "web", path: "/work/web", mark, application: "Shop" },
    { id: "archive", name: "archive", path: "/work/archive", mark },
  ],
  words,
};

describe("the dialog that arranges projects, drawn by the server", () => {
  it("says its texts, the applications to propose, the projects and repositories its script reads, and its words", () => {
    const projects = [
      project("orders", { application: "Shop", hub: "git@x:a.git" }),
      project("web", { application: "Shop", hub: "git@x:b.git" }),
      project("cart", { application: "Shop", hub: "git@x:b.git" }),
      project("ledger", { name: "@acme/ledger", application: "Back office" }),
      project("tools"),
      project("audit", { application: "Audit", hub: "git@x:c.git" }),
      project("stock", { application: "Audit", hub: "git@x:d.git" }),
    ];
    expect(inEnglish(arrangeViewOf(projects))).toEqual({
      opener: "+ Arrange into an application…",
      title: "Arrange into an application",
      name: "Application name",
      placeholder: "an existing application, or a new name",
      applications: ["Shop", "Back office", "Audit"],
      hubLabel: "Shared repository",
      hubSave: "Save the repository",
      hubNote:
        'Written ("hub") in each service\'s semantic-cucumber.json once its access is checked. Empty: the application stays local.',
      foot: 'The server writes "application" in the semantic-cucumber.json of each project concerned; it commits nothing.',
      cancel: "Cancel",
      save: "Save",
      done: "Saved",
      close: "Close",
      data: {
        address: "/__semantic-cucumber/applications",
        hubAddress: "/__semantic-cucumber/hub",
        hubs: { Shop: "git@x:b.git", "Back office": "", Audit: "git@x:c.git" },
        projects: [
          {
            id: "orders",
            name: "orders",
            path: "/work/orders",
            mark: { letters: "OR", hue: 60 },
            application: "Shop",
          },
          {
            id: "web",
            name: "web",
            path: "/work/web",
            mark: { letters: "WE", hue: 29 },
            application: "Shop",
          },
          {
            id: "cart",
            name: "cart",
            path: "/work/cart",
            mark: { letters: "CA", hue: 175 },
            application: "Shop",
          },
          {
            id: "ledger",
            name: "@acme/ledger",
            path: "/work/ledger",
            mark: { letters: "LE", hue: 272 },
            application: "Back office",
          },
          {
            id: "tools",
            name: "tools",
            path: "/work/tools",
            mark: { letters: "TO", hue: 188 },
          },
          {
            id: "audit",
            name: "audit",
            path: "/work/audit",
            mark: { letters: "AU", hue: 12 },
            application: "Audit",
          },
          {
            id: "stock",
            name: "stock",
            path: "/work/stock",
            mark: { letters: "ST", hue: 55 },
            application: "Audit",
          },
        ],
        words: {
          none: "No application",
          joins: "joins {application}",
          leaves: "leaves {application}",
          removed: "leaves {application}, for none",
          nothing: "No file to change.",
          count: [
            "1 file to change.",
            "2 files to change.",
            "3 files to change.",
            "4 files to change.",
            "5 files to change.",
            "6 files to change.",
            "7 files to change.",
          ],
          written: [
            "1 file changed, to commit in its project.",
            "2 files changed, to commit in each project.",
            "3 files changed, to commit in each project.",
            "4 files changed, to commit in each project.",
            "5 files changed, to commit in each project.",
            "6 files changed, to commit in each project.",
            "7 files changed, to commit in each project.",
          ],
          created: "(created)",
          deleted: "(deleted: nothing left in it)",
          refused: "Nothing was written — {project}: {reason}",
          failed: "The server did not answer: nothing was written.",
          checking: "Checking the access…",
          hubSaved: [
            "Saved: 1 file changed, to commit.",
            "Saved: 2 files changed, to commit.",
            "Saved: 3 files changed, to commit.",
            "Saved: 4 files changed, to commit.",
            "Saved: 5 files changed, to commit.",
            "Saved: 6 files changed, to commit.",
            "Saved: 7 files changed, to commit.",
          ],
        },
      },
    });
  });
});

describe("the dialog as it opens", () => {
  it("opens empty, on an application with its repository, on one without, and with projects given to tick and a reason", () => {
    expect({
      empty: arrangeOpeningOf(data),
      shop: arrangeOpeningOf(data, "Shop"),
      backOffice: arrangeOpeningOf(data, "Back office", [], ""),
      unknown: arrangeOpeningOf(
        data,
        "Billing",
        ["tools", "orders"],
        "they exchange events",
      ),
      ticked: arrangeOpeningOf(data, "", ["archive"], "a reason"),
    }).toEqual({
      empty: {
        name: "",
        checked: {
          tools: false,
          orders: false,
          ledger: false,
          web: false,
          archive: false,
        },
        suggest: null,
        hub: null,
      },
      shop: {
        name: "Shop",
        checked: {
          tools: false,
          orders: true,
          ledger: false,
          web: true,
          archive: false,
        },
        suggest: null,
        hub: "git@x:shop.git",
      },
      backOffice: {
        name: "Back office",
        checked: {
          tools: false,
          orders: false,
          ledger: true,
          web: false,
          archive: false,
        },
        suggest: null,
        hub: "",
      },
      unknown: {
        name: "Billing",
        checked: {
          tools: true,
          orders: true,
          ledger: false,
          web: false,
          archive: false,
        },
        suggest: "they exchange events",
        hub: null,
      },
      ticked: {
        name: "",
        checked: {
          tools: false,
          orders: false,
          ledger: false,
          web: false,
          archive: true,
        },
        suggest: "a reason",
        hub: null,
      },
    });
  });
});

describe("a name typed in the dialog", () => {
  it("ticks the projects of the application named, unticks those of the others, and leaves the projects of none", () => {
    const checked = {
      tools: true,
      orders: true,
      ledger: true,
      web: false,
      archive: false,
    };
    expect({
      shop: arrangeCheckedAfterNaming(data, checked, "  Shop "),
      other: arrangeCheckedAfterNaming(data, checked, "Billing"),
    }).toEqual({
      shop: {
        tools: true,
        orders: true,
        ledger: false,
        web: true,
        archive: false,
      },
      other: {
        tools: true,
        orders: false,
        ledger: false,
        web: false,
        archive: false,
      },
    });
  });
});

describe("the list of the dialog", () => {
  it("lists the groups of nothing chosen, nothing changing", () => {
    expect(
      arrangeScreenOf(data, "", {
        tools: false,
        orders: false,
        ledger: false,
        web: false,
        archive: false,
      }),
    ).toEqual({
      groups: [
        {
          heading: "No application",
          rows: [
            {
              id: "tools",
              name: "tools",
              path: "/work/tools",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: null,
            },
            {
              id: "archive",
              name: "archive",
              path: "/work/archive",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: null,
            },
          ],
        },
        {
          heading: "Shop",
          rows: [
            {
              id: "orders",
              name: "orders",
              path: "/work/orders",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: { tone: "now", text: "Shop" },
            },
            {
              id: "web",
              name: "web",
              path: "/work/web",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: { tone: "now", text: "Shop" },
            },
          ],
        },
        {
          heading: "Back office",
          rows: [
            {
              id: "ledger",
              name: "ledger",
              path: "/work/ledger",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: { tone: "now", text: "Back office" },
            },
          ],
        },
      ],
      count: "No file to change.",
      saveDisabled: true,
    });
  });

  it("puts the application named first and says what each project will do", () => {
    expect(
      arrangeScreenOf(data, " Shop ", {
        tools: true,
        orders: false,
        ledger: true,
        web: true,
        archive: false,
      }),
    ).toEqual({
      groups: [
        {
          heading: "Shop",
          rows: [
            {
              id: "orders",
              name: "orders",
              path: "/work/orders",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: { tone: "out", text: "leaves Shop, for none" },
            },
            {
              id: "web",
              name: "web",
              path: "/work/web",
              mark: { letters: "XX", hue: 1 },
              on: true,
              note: { tone: "now", text: "Shop" },
            },
          ],
        },
        {
          heading: "No application",
          rows: [
            {
              id: "tools",
              name: "tools",
              path: "/work/tools",
              mark: { letters: "XX", hue: 1 },
              on: true,
              note: { tone: "in", text: "joins Shop" },
            },
            {
              id: "archive",
              name: "archive",
              path: "/work/archive",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: null,
            },
          ],
        },
        {
          heading: "Back office",
          rows: [
            {
              id: "ledger",
              name: "ledger",
              path: "/work/ledger",
              mark: { letters: "XX", hue: 1 },
              on: true,
              note: { tone: "move", text: "leaves Back office" },
            },
          ],
        },
      ],
      count: "3 files to change.",
      saveDisabled: false,
    });
  });

  it("says the projects joining a new application and the ones leaving theirs", () => {
    expect(
      arrangeScreenOf(data, "Billing", {
        tools: true,
        orders: true,
        ledger: false,
        web: false,
        archive: true,
      }),
    ).toEqual({
      groups: [
        {
          heading: "No application",
          rows: [
            {
              id: "tools",
              name: "tools",
              path: "/work/tools",
              mark: { letters: "XX", hue: 1 },
              on: true,
              note: { tone: "in", text: "joins Billing" },
            },
            {
              id: "archive",
              name: "archive",
              path: "/work/archive",
              mark: { letters: "XX", hue: 1 },
              on: true,
              note: { tone: "in", text: "joins Billing" },
            },
          ],
        },
        {
          heading: "Shop",
          rows: [
            {
              id: "orders",
              name: "orders",
              path: "/work/orders",
              mark: { letters: "XX", hue: 1 },
              on: true,
              note: { tone: "move", text: "leaves Shop" },
            },
            {
              id: "web",
              name: "web",
              path: "/work/web",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: { tone: "now", text: "Shop" },
            },
          ],
        },
        {
          heading: "Back office",
          rows: [
            {
              id: "ledger",
              name: "ledger",
              path: "/work/ledger",
              mark: { letters: "XX", hue: 1 },
              on: false,
              note: { tone: "now", text: "Back office" },
            },
          ],
        },
      ],
      count: "3 files to change.",
      saveDisabled: false,
    });
  });

  it("keeps every project where it is when the ticked ones have no name to join", () => {
    expect(
      arrangeScreenOf(data, "   ", {
        tools: true,
        orders: true,
        ledger: false,
        web: true,
        archive: false,
      }).count,
    ).toEqual("No file to change.");
  });
});

describe("after the server wrote the files", () => {
  it("says how many files changed and, for each, its outcome and the lines changed", () => {
    expect(
      arrangeWrittenOf(
        [
          {
            project: "tools",
            file: "/work/tools/semantic-cucumber.json",
            outcome: "created",
            to: "Shop",
          },
          {
            project: "ledger",
            file: "/work/ledger/semantic-cucumber.json",
            outcome: "changed",
            from: "Back office",
            to: 'Shop "2"',
          },
          {
            project: "web",
            file: "/work/web/semantic-cucumber.json",
            outcome: "deleted",
            from: "Shop",
          },
        ],
        words,
      ),
    ).toEqual({
      said: "3 files changed.",
      files: [
        {
          project: "tools",
          file: "/work/tools/semantic-cucumber.json",
          outcome: "(created)",
          removed: null,
          added: '+  "application": "Shop"',
        },
        {
          project: "ledger",
          file: "/work/ledger/semantic-cucumber.json",
          outcome: null,
          removed: '-  "application": "Back office"',
          added: '+  "application": "Shop \\"2\\""',
        },
        {
          project: "web",
          file: "/work/web/semantic-cucumber.json",
          outcome: "(deleted)",
          removed: '-  "application": "Shop"',
          added: null,
        },
      ],
    });
  });
});

describe("a refusal of the server", () => {
  it("names the project refused, or says the server did not answer", () => {
    expect([
      arrangeRefusalOf(
        JSON.stringify({
          project: "tools",
          reason: "no semantic-cucumber.json",
        }),
        words,
      ),
      arrangeRefusalOf(JSON.stringify({ project: "tools" }), words),
      arrangeRefusalOf(JSON.stringify({ reason: "busy" }), words),
      arrangeRefusalOf("oops", words),
      arrangeRefusalOf("", words),
    ]).toEqual([
      "Nothing was written — tools: no semantic-cucumber.json",
      "Nothing was written — tools: {reason}",
      "The server did not answer.",
      "The server did not answer.",
      "The server did not answer.",
    ]);
  });
});

describe("the answer on a repository", () => {
  it("says the files saved, the refusal, or that the server did not answer", () => {
    expect([
      hubAnswerOf({ ok: true, body: { written: [1, 2] } }, words),
      hubAnswerOf({ ok: false, body: { said: "not a repository" } }, words),
      hubAnswerOf({ ok: false, body: {} }, words),
      hubAnswerOf(null, words),
    ]).toEqual([
      { text: "Saved: 2 files.", tone: "ok" },
      { text: "not a repository", tone: "ko" },
      { text: "The server did not answer.", tone: "ko" },
      { text: "The server did not answer.", tone: null },
    ]);
  });
});
