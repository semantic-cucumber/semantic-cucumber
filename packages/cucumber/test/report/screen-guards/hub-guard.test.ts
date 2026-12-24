import { Window } from "../page-window";
import { describe, expect, it } from "vitest";
import type { HubPanel } from "../../../src/report/pages/shared/hub/hub-offer";
import { hubPanelPageOf } from "../pages/shared/hub/hub-panel-page";
import { asServedAt } from "../../entry-points/server/served-page-fixture";
import { ScreenGuard } from "./screen-guard";

// The guard of the shared repository's panel: its banner, its dialog, and what its script writes as the server answers.
const NOT_TEXT = [/\.(current|tool|state|placeholder)$/, /^create\.url$/, /^choose\.applications\./];
const now = Date.parse("2026-10-30T12:00:00Z");
const owner = { kind: "application" as const, name: "Shop" };
const project = { kind: "project" as const, id: "p1" };
const panels: Record<string, HubPanel> = {
  "offer, application": { owner, name: "Shop", view: { conflicting: false, missing: [] } },
  "offer, lone project": { owner: project, name: "tools", view: { conflicting: false, missing: [] }, applications: ["Shop", "Back"] },
  "published, fetched, up to date": {
    owner,
    name: "Shop",
    view: { url: "git@x:shop.git", conflicting: false, missing: [], publishedAt: new Date(now - 3 * 3600_000), fetchedAt: new Date(now - 86400_000) },
  },
  conflicting: { owner, name: "Shop", view: { url: "git@x:shop.git", conflicting: true, missing: ["a"], pending: "run" } },
  missing: { owner, name: "Shop", view: { url: "git@x:shop.git", conflicting: false, missing: ["ledger", "archive"], pending: "first" } },
  "pending modified": { owner, name: "Shop", view: { url: "git@x:shop.git", conflicting: false, missing: [], pending: "modified" } },
};
const move = (said: string, down = false) => ({ said, down });
const news = {
  news: "first",
  cases: [
    { project: "orders", moves: [move("+2 cases"), move("+1 route"), move("+3 scenarios")] },
    { project: "catalog", moves: [move("+1 case"), move("−4 pts", true)] },
    { project: "ledger", moves: [] },
  ],
};
const answering: Record<string, Record<string, { ok: boolean; body: unknown }>> = {
  happy: {
    "/__semantic-cucumber/hub": { ok: true, body: { written: [{ project: "orders", file: "/w/orders/semantic-cucumber.json" }] } },
    "/__semantic-cucumber/hub/publish": { ok: true, body: { pushed: true, projects: 3, url: "git@x:shop.git" } },
    "/__semantic-cucumber/hub/fetch": { ok: true, body: { added: 2, url: "git@x:shop.git" } },
  },
  failing: {
    "/__semantic-cucumber/hub": { ok: false, body: { said: "Unreachable repository" } },
    "/__semantic-cucumber/hub/publish": { ok: false, body: {} },
    "/__semantic-cucumber/hub/fetch": { ok: false, body: { said: "Refused" } },
  },
};

describe("the guard of the shared repository's panel: the page shows the view, all of it, and nothing else", () => {
  it("holds on the banner, the dialog and what the script writes, whatever the server answers", async () => {
    const guard = new ScreenGuard({ notText: NOT_TEXT });
    for (const [label, panel] of Object.entries(panels)) {
      for (const [answersLabel, answers] of Object.entries(answering)) {
        for (const onGuide of [false, true]) {
          const window = new Window({ url: "http://localhost/applications/Shop/" });
          Object.assign(window, {
            fetch: (address: string) => {
              // The page around the panel tells the server it is open: a server that never answers leaves it be.
              if (address.endsWith("/presence")) return new Promise(() => undefined);
              const answer = address.endsWith("/news") ? { ok: answersLabel === "happy", body: news } : (answers[address] ?? { ok: false, body: {} });
              return Promise.resolve({ ok: answer.ok, json: () => Promise.resolve(answer.body) });
            },
          });
          const dialogs = window.HTMLDialogElement.prototype as unknown as { showModal: () => void; close: () => void };
          dialogs.showModal = function (this: { open: boolean }) {
            this.open = true;
          };
          dialogs.close = function (this: { open: boolean }) {
            this.open = false;
          };
          Object.defineProperty(window.location, "reload", { value: () => undefined, configurable: true });
          window.document.write(
            asServedAt(window.location.href, hubPanelPageOf(panel, "en", new Date(now), onGuide)),
          );
          const settle = async () => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            await window.happyDOM.waitUntilComplete();
          };
          await settle();
          const document = window.document as unknown as Document;
          const dialog = document.getElementById("hub") as HTMLElement & { shownView?: unknown };
          // The panel's own parts, in the page that shows it: its offer or its line, what it asks for, its dialog.
          const inspect = (state: string) =>
            document.querySelectorAll("#hubOffer, #hubLine, #hubToDo, #hub").forEach((part) => guard.inspect(`${label}, ${answersLabel}${onGuide ? ", guide" : ""}: ${state}`, part, dialog.shownView));
          const click = async (element: Element | null) => {
            if (!element) return;
            (element as HTMLElement).click();
            await settle();
          };
          inspect("open");
          await click(document.getElementById("hubNewsMore"));
          inspect("news unfolded");
          await click(document.getElementById("hubNewsMore"));
          inspect("news folded again");
          await click(document.querySelector("[data-hub-open]"));
          inspect("dialog");
          const joining = document.getElementById("hubJoining") as HTMLInputElement | null;
          if (joining) {
            await click(document.getElementById("hubNext"));
            inspect("chose the project");
          }
          (document.getElementById("hubUrl") as HTMLInputElement).value = "git@x:shop.git";
          await click(document.getElementById("hubSave"));
          inspect("saved");
          await click(document.querySelector("#hubSaved [data-hub-publish]"));
          inspect("published");
          await click(document.querySelector("#hubDone [data-hub-close]"));
          await click(document.querySelector("[data-hub-fetch]"));
          inspect("fetched");
          await click(document.querySelector("[data-hub-declare]"));
          inspect("declared");
          await window.happyDOM.close();
        }
      }
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);
});
