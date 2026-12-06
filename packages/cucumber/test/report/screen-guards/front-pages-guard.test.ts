import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ReportModel } from "../../../src/model/judgements/project/model";
import { renderFromModel } from "../../../src/report/pages/run-report/document/render-report";
import { openPage } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of a front's pages: the grid with its run and without, every page and every tab, every
// scenario of its picker, every stack unfolded; the sheet of every page a scenario's journey offers.
process.env.TZ = "UTC";

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(
  fs.readFileSync(
    path.join(here, "models", "demo-shop-storefront.model.json"),
    "utf8",
  ),
) as ReportModel;
const NOT_TEXT = [
  /\.(index|scenario|frame|failed|kind|view|warn|on|stacked|unused|type|slot|status|route)$/,
  /^captureShown$/,
  /\.band\.label$/,
  /^(route)$/,
];
type Viewed = HTMLElement & { shownView?: unknown; close?: () => void };

function variants(): { readonly name: string; readonly model: ReportModel }[] {
  const withoutRun = structuredClone(storefront) as unknown as {
    execution: unknown;
    actionCoverage?: unknown;
  };
  withoutRun.execution = null;
  delete withoutRun.actionCoverage;
  return [
    { name: "with its run", model: storefront },
    { name: "without a run", model: withoutRun as unknown as ReportModel },
  ];
}

describe("the guard of the pages of a front: the page shows its screens, all of them, and nothing else", () => {
  it("holds on the storefront", async () => {
    const outside =
      ".fp-body, .fp-hot, .fp-legend, #fpScnDetail, .ps-scns-holder, .fp-crossing";
    const grid = new ScreenGuard({ notText: NOT_TEXT });
    const page = new ScreenGuard({
      notText: [...NOT_TEXT, /^scenarios\./],
      outside,
    });
    const parts = new ScreenGuard({
      notText: NOT_TEXT,
      outside: "#fpScnDetail",
    });
    // The scenarios of a page, under its tab or in its sheet, are the part of its screen that the guard of the page leaves out.
    const crossing = new ScreenGuard({
      notText: [...NOT_TEXT, /^(?!scenarios\.)/],
      outside: "#fpScnDetail",
    });
    for (const { name, model } of variants()) {
      const { document, settle, close } = await openPage(
        renderFromModel(model, { locale: "en" }),
      );
      const window = document.defaultView as unknown as { Event: typeof Event };
      const lookParts = (label: string) => {
        const pageView = (document.getElementById("fpPage") as Viewed)
          .shownView;
        for (const part of Array.from(
          document.querySelectorAll<Viewed>(".fp-body, .fp-legend, #feOrigin, .fp-crossing"),
        )) {
          if (part.shownView === undefined || part.shownView === null) continue;
          (part.shownView === pageView ? crossing : parts).inspect(
            label,
            part,
            part.shownView,
          );
        }
      };
      document
        .querySelector<HTMLElement>('.tab[data-panel="p-front-pages"]')
        ?.click();
      await settle();
      const shownGrid = document.getElementById("fpGrid") as Viewed;
      grid.inspect(`${name}, grid`, shownGrid, shownGrid.shownView);
      const cards = document.querySelectorAll("#fpGrid .fp-card").length;
      for (let index = 0; index < cards; index++) {
        document
          .querySelectorAll<HTMLElement>("#fpGrid .fp-card")
          [index]!.click();
        await settle();
        const shownPage = document.getElementById("fpPage") as Viewed;
        for (const view of Array.from(
          document.querySelectorAll<HTMLElement>("#fpPage .fp-tabs button"),
        ).map((button) => button.dataset.v)) {
          document
            .querySelector<HTMLElement>(
              `#fpPage .fp-tabs button[data-v="${view}"]`,
            )
            ?.click();
          await settle();
          page.inspect(
            `${name}, page ${index} ${view}`,
            shownPage,
            shownPage.shownView,
          );
          lookParts(`${name}, page ${index} ${view}`);
          const pick = document.getElementById(
            "fpScn",
          ) as HTMLSelectElement | null;
          if (pick)
            for (const value of Array.from(pick.options).map(
              (option) => option.value,
            )) {
              pick.value = value;
              pick.dispatchEvent(new window.Event("change"));
              await settle();
              lookParts(`${name}, page ${index} scenario ${value}`);
            }
          for (
            let stack = 0;
            stack < 5 &&
            document.querySelector("#fpPage .fe-card.fp-stack") !== null;
            stack++
          ) {
            document
              .querySelector<HTMLElement>("#fpPage .fe-card.fp-stack")!
              .click();
            await settle();
            lookParts(`${name}, page ${index} ${view} unfold ${stack}`);
          }
        }
        document.getElementById("fpBack")?.click();
        await settle();
      }
      document
        .querySelector<HTMLElement>('.tab[data-panel="p-front-scn"]')
        ?.click();
      await settle();
      for (
        let closed = document.querySelector<HTMLElement>('#fsTree .tree-node[aria-expanded="false"]');
        closed !== null;
        closed = document.querySelector<HTMLElement>('#fsTree .tree-node[aria-expanded="false"]')
      ) {
        closed.click();
        await settle();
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
        for (
          let chip = 0;
          chip < document.querySelectorAll("#fsHead .fs-chip.cl").length;
          chip++
        ) {
          document
            .querySelectorAll<HTMLElement>("#fsHead .fs-chip.cl")
            [chip]!.click();
          await settle();
          const sheet = document.getElementById("pageSheet") as Viewed;
          page.inspect(
            `${name}, sheet of scenario ${index} stop ${chip}`,
            sheet,
            sheet.shownView,
          );
          const scenarios = sheet.querySelector<Viewed>(".ps-scns-holder");
          const body = document.getElementById("pageSheetBody") as Viewed;
          if (scenarios !== null)
            crossing.inspect(
              `${name}, sheet scenarios ${index} ${chip}`,
              scenarios,
              body.shownView,
            );
          lookParts(`${name}, sheet ${index} ${chip}`);
          sheet.close?.();
        }
      }
      await close();
    }
    expect({
      grid: grid.verdict(),
      page: page.verdict(),
      parts: parts.verdict(),
      crossing: crossing.verdict(),
    }).toEqual({
      grid: { misses: [], strays: [], unshown: [] },
      crossing: { misses: [], strays: [], unshown: [] },
      page: { misses: [], strays: [], unshown: [] },
      parts: { misses: [], strays: [], unshown: [] },
    });
  }, 600_000);
});
