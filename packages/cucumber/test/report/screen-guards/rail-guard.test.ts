import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { describe, expect, it } from "vitest";
import type { ProjectChoice } from "../../../src/workspace/registry/applications/project-choices";
import type { ReportModel } from "../../../src/model/judgements/project/model";
import {
  SERVER_PAGE_MARK,
  STATIC_SITE_MARK,
  withPageMark,
} from "../../../src/report/shell/served/served-page";
import { projectRail } from "../../../src/report/pages/shared/rail/project-rail";
import { serverPageClient } from "../../../src/report/shell/served/server-page-client";
import { renderFromModel } from "../../../src/report/pages/run-report/document/render-report";
import { openPage, railShownIn } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of the rail and of the title's menu, on projects of every kind and every way a report opens.
process.env.TZ = "UTC";

const here = path.dirname(fileURLToPath(import.meta.url));
const translate = createTranslator(CATALOGS.en, "en");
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
const loose = [
  project("orders", {
    current: true,
    live: true,
    lastRun: "2026-10-29T08:15:00Z",
  }),
  project("catalog", { live: true, running: true }),
  project("ledger", {
    stored: true,
    path: "store:ledger",
    lastRun: "2026-10-20T10:00:00Z",
  }),
  project("billing", { report: "/work/billing/report.html" }),
  project("archive"),
  project("shop-web", { live: true, front: true }),
  project("stock-a", { name: "@acme/stock", live: true }),
  project("stock-b", {
    name: "@other/stock",
    path: "/work/x/stock",
    live: true,
  }),
  project("tools-a", { name: "tools", path: "/a/clone/tools", live: true }),
  project("tools-b", { name: "tools", path: "/b/clone/tools", live: true }),
];
const grouped = [
  project("orders", {
    current: true,
    live: true,
    application: "Shop",
    lastRun: "2026-10-29T08:15:00Z",
  }),
  project("shop-web", { live: true, front: true, application: "Shop" }),
  project("ledger", {
    stored: true,
    path: "store:ledger",
    application: "Back office",
  }),
  project("tools", { live: true }),
  project("archive"),
];
const rails = {
  "no project": () => projectRail([], translate, "en"),
  "loose projects": () => projectRail(loose, translate, "en"),
  "beside a report": () => projectRail(loose, translate, "en", { besideReport: true }),
  "grouped, application shown": () =>
    projectRail(grouped, translate, "en", {
      currentApplication: "Back office",
    }),
  "a grouping offered": () =>
    projectRail(grouped, translate, "en", {
      hint: {
        projects: ["/work/tools", "/work/archive"],
        ticked: ["/work/tools"],
        events: ["A", "B", "C"],
        routes: ["GET /a"],
      },
    }),
};

const model = JSON.parse(
  fs.readFileSync(
    path.join(here, "models", "demo-shop-orders.model.json"),
    "utf8",
  ),
) as ReportModel;
const choices = grouped.map((choice) =>
  choice.id === "archive"
    ? choice
    : { ...choice, report: `/work/${choice.id}/report.html` },
);
const namesakes = [
  project("tools-a", {
    name: "tools",
    path: "/a/tools",
    current: true,
    live: true,
  }),
  {
    ...project("tools-b", { name: "tools", path: "/b/tools", live: true }),
    where: "b",
  },
  project("none"),
];
const reports = {
  served: [
    withPageMark(
      renderFromModel(model, { locale: "en", projects: choices }),
      SERVER_PAGE_MARK,
    ),
    "http://localhost/",
  ],
  "served, namesakes": [
    withPageMark(
      renderFromModel(model, { locale: "en", projects: namesakes }),
      SERVER_PAGE_MARK,
    ),
    "http://localhost/",
  ],
  exported: [
    withPageMark(
      renderFromModel(model, { locale: "en", projects: choices }),
      STATIC_SITE_MARK,
    ),
    "https://pages.example/projects/orders/",
  ],
  "opened elsewhere": [
    renderFromModel(model, { locale: "en", projects: choices }),
    "http://localhost/report.html",
  ],
  "a file": [
    renderFromModel(model, { locale: "en", projects: choices }),
    "file:///work/orders/report.html",
  ],
  services: [
    renderFromModel(model, {
      locale: "en",
      services: [
        { index: 0, name: "orders" },
        { index: 1, name: "catalog" },
      ],
    }),
    "http://localhost/service/0",
  ],
} as const;

describe("the guard of the rail and of the title menu: the page shows the view, all of it, and nothing else", () => {
  it("holds on each rail", async () => {
    const guard = new ScreenGuard({
      notText: [/\.(href|state|hue|fold|page)$/, /^hint\.opening\./],
      outside: "#railSettings, #arrange, #arrangeOpen",
    });
    for (const [label, rail] of Object.entries(rails)) {
      const { document, close } = await openPage(
        `<!doctype html><html><head></head><body>${rail()}</body></html>`,
      );
      guard.inspect(
        label,
        document.querySelector("aside.rail")!,
        railShownIn(document),
      );
      await close();
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);

  it("holds on each title menu", async () => {
    const guard = new ScreenGuard({ notText: [/\.href$/] });
    for (const [label, [html, url]] of Object.entries(reports)) {
      const { document, close } = await openPage(html, url);
      const menu = document.getElementById("rptMenu") as HTMLElement & {
        shownView?: unknown;
      };
      guard.inspect(label, menu, menu.shownView);
      await close();
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);

  it('holds on the foot of the rail through its gestures', async () => {
    const guard = new ScreenGuard({ notText: [/^view\.(placeholder|applications|languagesLabel|data|words)\b/, /\.(code|hue|id|tone)$/, /^shown\.port$/, /^opening\.(name|checked|hub)\b/] });
    const choices = [
      project('orders', { current: true, live: true, application: 'Shop', hub: 'git@x:shop.git' }),
      project('web', { live: true, front: true, application: 'Shop' }),
      project('ledger', { live: true, application: 'Back office' }),
      project('tools', { live: true }),
      project('archive', { live: true }),
    ];
    const rail = projectRail(choices, translate, 'en', { hint: { projects: ['/work/tools', '/work/archive'], ticked: ['/work/tools'], events: ['OrderPlaced'], routes: [] } });
    const { document, settle, close } = await openPage(`<!doctype html><html><head>${SERVER_PAGE_MARK}</head><body>${rail}${serverPageClient('en')}</body></html>`);
    const window = document.defaultView as unknown as Window & { __reportPage: { commands: { arrange: (application: string, ticked?: string[], reason?: string) => void } } };
    const answers: ({ status: number; body: string } | 'down')[] = [];
    (window as unknown as { fetch: unknown }).fetch = async () => {
      const answer = answers.shift() ?? { status: 404, body: '{}' };
      if (answer === 'down') throw new Error('down');
      return { ok: answer.status < 400, status: answer.status, text: async () => answer.body, json: async () => JSON.parse(answer.body) };
    };
    const byId = (id: string) => document.getElementById(id) as HTMLElement & { shownView?: unknown; value: string; checked: boolean };
    const answered = async () => { for (let turn = 0; turn < 5; turn++) await new Promise((done) => setTimeout(done)); await settle(); };
    const inspect = (label: string) => {
      guard.inspect(`${label} · opener`, byId('arrangeOpen'), byId('arrange').shownView);
      guard.inspect(`${label} · dialog`, byId('arrange'), byId('arrange').shownView);
      guard.inspect(`${label} · settings`, byId('railSettings'), byId('railSettings').shownView);
    };
    const type = (name: string) => { byId('arrangeName').value = name; byId('arrangeName').dispatchEvent(new (window as unknown as { Event: typeof Event }).Event('input')); };
    const tick = (id: string) => { const box = document.querySelector<HTMLInputElement>(`#arrangeList input[data-id="${id}"]`)!; box.checked = !box.checked; box.dispatchEvent(new (window as unknown as { Event: typeof Event }).Event('change', { bubbles: true })); };

    inspect('closed');
    byId('arrangeOpen').click(); inspect('opened');
    tick('tools'); type('Shop'); inspect('Shop named');
    tick('orders'); type('Billing'); tick('archive'); inspect('a new application');
    window.__reportPage.commands.arrange('Shop', ['tools'], 'they exchange OrderPlaced'); inspect('opened from a hint');
    answers.push({ status: 200, body: JSON.stringify({ written: [{}, {}] }) }); byId('arrangeHubSave').click(); await answered(); inspect('repository saved');
    answers.push({ status: 400, body: JSON.stringify({ said: 'not a repository' }) }); byId('arrangeHubSave').click(); await answered(); inspect('repository refused');
    answers.push('down'); byId('arrangeHubSave').click(); await answered(); inspect('repository unreachable');
    answers.push({ status: 409, body: JSON.stringify({ project: 'tools', reason: 'no file' }) }); byId('arrangeSave').click(); await answered(); inspect('refused');
    answers.push({ status: 200, body: JSON.stringify({ written: [{ project: 'tools', file: '/work/tools/semantic-cucumber.json', outcome: 'created', to: 'Shop' }, { project: 'ledger', file: '/work/ledger/semantic-cucumber.json', outcome: 'changed', from: 'Back office', to: 'Shop' }, { project: 'web', file: '/work/web/semantic-cucumber.json', outcome: 'deleted', from: 'Shop' }] }) });
    byId('arrangeSave').click(); await answered(); inspect('written');
    answers.push({ status: 200, body: JSON.stringify({ port: 4321, file: '/home/me/settings.json' }) }); byId('settingsButton').click(); await answered(); inspect('settings read');
    answers.push({ status: 400, body: 'a port from 1024 to 65535' }); byId('settingsPortSave').click(); await answered(); inspect('port refused');
    answers.push({ status: 200, body: '' }); byId('settingsPortSave').click(); await answered(); inspect('port saved');
    await close();

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);
});
