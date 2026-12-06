import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ReportModel } from "../../../src/model/judgements/project/model";
import { renderFromModel } from "../../../src/report/pages/run-report/document/render-report";
import { openPage } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of a front's home: with its run, with its ways failed, without a run, each gauge explained, each page to
// strengthen unfolded and folded, every card shown past « see all ».
process.env.TZ = "UTC";

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(
  fs.readFileSync(
    path.join(here, "models", "demo-shop-storefront.model.json"),
    "utf8",
  ),
) as ReportModel;
const NOT_TEXT = [
  /\.(key|defect|tier|section|hidden|narrow|touched|split|kind|route|failing|dot|countFails|percent|scenario)$/,
  /\.runs\.\d+\.(key|way|status)$/,
];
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

describe("the guard of the home of a front: the page shows its screen, all of it, and nothing else", () => {
  it("holds on the storefront", async () => {
    const guard = new ScreenGuard({ notText: NOT_TEXT });
    for (const { name, model } of variants()) {
      const { document, settle, close } = await openPage(
        renderFromModel(model, { locale: "en" }),
      );
      const body = () => document.getElementById("fhBody") as Viewed;
      const look = (label: string) =>
        guard.inspect(`${name}, ${label}`, body(), body().shownView);
      look("opened");
      const gauges = () =>
        Array.from(document.querySelectorAll<HTMLElement>("#fhBody .hh-stat"));
      for (let index = 0; index < gauges().length; index++) {
        gauges()[index]!.click();
        await settle();
        look(`gauge ${index} explained`);
      }
      gauges().find((gauge) => gauge.classList.contains("active"))?.click();
      await settle();
      const more = document.getElementById("fhActMore");
      if (more !== null) {
        more.click();
        await settle();
        look("all the pages shown");
        more.click();
        await settle();
        look("the pages folded back");
      }
      const cards = () =>
        Array.from(
          document.querySelectorAll<HTMLElement>("#fhActGrid .home-uncov-card"),
        );
      for (let index = 0; index < cards().length; index++) {
        cards()[index]!.click();
        await settle();
        look(`page ${index} unfolded`);
      }
      if (cards().length > 0) {
        document
          .querySelector<HTMLElement>("#fhActGrid .home-uncov-card.expanded")
          ?.click();
        await settle();
        look("the last page folded");
      }
      await close();
    }
    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 120_000);
});
