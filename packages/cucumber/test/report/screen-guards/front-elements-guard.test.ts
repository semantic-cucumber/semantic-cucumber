import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ReportModel } from "../../../src/model/judgements/project/model";
import { renderFromModel } from "../../../src/report/pages/run-report/document/render-report";
import { openPage } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of a front's elements tab and of an element's sheet: with its run and without, every
// family, a few searches, every stack unfolded, every card opened.
process.env.TZ = "UTC";

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(
  fs.readFileSync(
    path.join(here, "models", "demo-shop-storefront.model.json"),
    "utf8",
  ),
) as ReportModel;
const NOT_TEXT = [
  /\.(index|on|used|touched|layout|stacked|kind|type|slot|first|last|status)$/,
  /^families\.\d+\.name$/,
  /^kind$/,
  /^body\.kind$/,
  /\.band\.label$/,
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

describe("the guard of the elements of a front: the page shows its screens, all of them, and nothing else", () => {
  it("holds on the storefront", async () => {
    const tab = new ScreenGuard({ notText: NOT_TEXT });
    const sheet = new ScreenGuard({
      notText: NOT_TEXT,
      outside: "#feOrigin, .fe-shot-frame, iframe",
    });
    for (const { name, model } of variants()) {
      const { document, settle, close } = await openPage(
        renderFromModel(model, { locale: "en" }),
      );
      const window = document.defaultView as unknown as { Event: typeof Event };
      const look = (label: string) => {
        for (const id of ["feHead", "feTextCount", "feFamilies", "feBody"]) {
          const part = document.getElementById(id) as Viewed;
          tab.inspect(`${name}, ${label}, ${id}`, part, part.shownView);
        }
      };
      document
        .querySelector<HTMLElement>('.tab[data-panel="p-front-el"]')
        ?.click();
      await settle();
      for (const family of Array.from(
        document.querySelectorAll<HTMLElement>("#feFamilies button"),
      ).map((button) => button.dataset.family)) {
        document
          .querySelector<HTMLElement>(
            `#feFamilies button[data-family="${family}"]`,
          )
          ?.click();
        await settle();
        look(family!);
        const field = document.getElementById("feText") as HTMLInputElement;
        for (const typed of ["a", " pay ", "zzzz", ""]) {
          field.value = typed;
          field.dispatchEvent(new window.Event("input"));
          await settle();
          look(`${family} search ${typed}`);
        }
        for (
          let guard = 0;
          guard < 10 &&
          document.querySelector("#feBody .fe-card.fp-stack") !== null;
          guard++
        ) {
          document
            .querySelector<HTMLElement>("#feBody .fe-card.fp-stack")!
            .click();
          await settle();
          look(`${family} unfolded ${guard}`);
        }
        const count = document.querySelectorAll("#feBody .fe-card").length;
        for (let index = 0; index < count && index < 40; index++) {
          document
            .querySelectorAll<HTMLElement>("#feBody .fe-card")
            [index]!.click();
          await settle();
          const dialog = document.getElementById("feDlg") as Viewed;
          if (dialog.shownView !== undefined)
            sheet.inspect(
              `${name}, ${family} card ${index}`,
              dialog,
              dialog.shownView,
            );
          dialog.close?.();
        }
      }
      await close();
    }
    expect({ tab: tab.verdict(), sheet: sheet.verdict() }).toEqual({
      tab: { misses: [], strays: [], unshown: [] },
      sheet: { misses: [], strays: [], unshown: [] },
    });
  }, 300_000);
});
