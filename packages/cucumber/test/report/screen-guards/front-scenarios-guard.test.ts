import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ReportModel } from "../../../src/model/judgements/project/model";
import { renderFromModel } from "../../../src/report/pages/run-report/document/render-report";
import { openPage } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of a front's scenarios tab: with its run, with its ways failed, without a run; every option
// of every filter, a few searches, every scenario of the tree unfolded and every way of its head.
process.env.TZ = "UTC";

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(
  fs.readFileSync(
    path.join(here, "models", "demo-shop-storefront.model.json"),
    "utf8",
  ),
) as ReportModel;
const NOT_TEXT = [/\.(index|value|status|way|on|route|declared|node|open|current|key|chosen)$/, /^filters\.text$/, /\.payloads\./];
type Viewed = HTMLElement & { shownView?: unknown };

function variants(): { readonly name: string; readonly model: ReportModel }[] {
  const withoutRun = structuredClone(storefront) as unknown as {
    execution: unknown;
    actionCoverage?: unknown;
  };
  withoutRun.execution = null;
  delete withoutRun.actionCoverage;
  const failedWays = structuredClone(storefront) as unknown as {
    execution: { variants?: Record<string, { status: string }[]> };
  };
  for (const list of Object.values(failedWays.execution.variants ?? {}))
    for (const each of list) each.status = "failed";
  return [
    { name: "with its run", model: storefront },
    { name: "without a run", model: withoutRun as unknown as ReportModel },
    {
      name: "with its ways failed",
      model: failedWays as unknown as ReportModel,
    },
  ];
}

describe("the guard of the scenarios of a front: the page shows its screens, all of them, and nothing else", () => {
  it("holds on the storefront", async () => {
    const list = new ScreenGuard({ notText: NOT_TEXT });
    const head = new ScreenGuard({ notText: NOT_TEXT });
    for (const { name, model } of variants()) {
      const { document, settle, close } = await openPage(
        renderFromModel(model, { locale: "en" }),
      );
      const window = document.defaultView as unknown as { Event: typeof Event };
      const look = (label: string) => {
        for (const id of ["fsTreeFilters", "fsTree"]) {
          const part = document.getElementById(id) as Viewed;
          list.inspect(`${name}, ${label}, ${id}`, part, part.shownView);
        }
        const shownHead = document.getElementById("fsHead") as Viewed;
        head.inspect(`${name}, ${label}`, shownHead, shownHead.shownView);
      };
      document
        .querySelector<HTMLElement>('.tab[data-panel="p-front-scn"]')
        ?.click();
      await settle();
      look("opened");
      for (const id of ["fsTreeActor", "fsTreeStatus"]) {
        const values = Array.from(
          (document.getElementById(id) as HTMLSelectElement | null)?.options ??
            [],
        ).map((option) => option.value);
        for (const value of values.length ? [...values, ""] : []) {
          const select = document.getElementById(id) as HTMLSelectElement;
          select.value = value;
          select.dispatchEvent(new window.Event("change"));
          await settle();
          look(`${id} ${value}`);
        }
      }
      const text = document.getElementById("fsTreeFilter") as HTMLInputElement;
      for (const typed of ["order", "  zzzz ", ""]) {
        text.value = typed;
        text.dispatchEvent(new window.Event("input"));
        await settle();
        look(`search ${typed}`);
      }
      for (
        let closed = document.querySelector<HTMLElement>('#fsTree .tree-node[aria-expanded="false"]');
        closed !== null;
        closed = document.querySelector<HTMLElement>('#fsTree .tree-node[aria-expanded="false"]')
      ) {
        closed.click();
        await settle();
        look("unfolded one more node");
      }
      for (
        let index = 0;
        index < document.querySelectorAll("#fsTree .tree-scn").length;
        index++
      ) {
        document
          .querySelectorAll<HTMLElement>("#fsTree .tree-scn")
          [index]!.click();
        await settle();
        look(`scenario ${index}`);
        for (const way of Array.from(
          document.querySelectorAll<HTMLElement>("#fsHead .fs-way"),
        ).map((chip) => chip.dataset.way)) {
          document
            .querySelector<HTMLElement>(`#fsHead .fs-way[data-way="${way}"]`)
            ?.click();
          await settle();
          look(`scenario ${index} way ${way}`);
        }
      }
      await close();
    }
    expect({ list: list.verdict(), head: head.verdict() }).toEqual({
      list: { misses: [], strays: [], unshown: [] },
      head: { misses: [], strays: [], unshown: [] },
    });
  }, 300_000);
});
