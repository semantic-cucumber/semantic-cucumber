import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ReportModel } from "../../../src/model/judgements/project/model";
import { renderFromModel } from "../../../src/report/pages/run-report/document/render-report";
import { openPage } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of the replay: every frame reached by the arrow, each step and gesture of the list, the bar's
// tooltip over its whole width, the marks of each frame. The bench's storefront captured every scenario: one is told it
// lost assets, another its replay, to read those two states too.
process.env.TZ = "UTC";

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(
  fs.readFileSync(
    path.join(here, "models", "demo-shop-storefront.model.json"),
    "utf8",
  ),
) as ReportModel;
const PLAYER_NOT_TEXT = [
  /^kind$/,
  /\.(role|frame|ended)$/,
  /^poster\.label$/,
  /^controls\.(play|pause|previous|next)$/,
];
type Viewed = HTMLElement & { shownView?: unknown };
type Scenario = { key?: string; feature: string; scenario: string };
type Runs = Record<string, { replay?: { missing: string[] } }>;
const runKeyOf = (scenario: Scenario) =>
  scenario.key ||
  `${scenario.feature.split("/").pop() || scenario.feature}|${scenario.scenario}`;

async function walkReplays(
  model: ReportModel,
  player: ScreenGuard,
  marks: ScreenGuard,
  only?: (scenario: Scenario) => boolean,
): Promise<void> {
  const { document, settle, close } = await openPage(
    renderFromModel(model, { locale: "en" }),
  );
  const window = document.defaultView as unknown as {
    openScenarioByKey: (key: string) => void;
    MouseEvent: typeof MouseEvent;
    Element: { prototype: { animate?: unknown } };
  };
  window.Element.prototype.animate ??= () => ({
    finished: Promise.resolve(),
    cancel() {},
  });
  const box = () => document.getElementById("usecaseBox") as Viewed;
  const look = (label: string) => {
    const shown = box().querySelector<Viewed>(".rp, .view-missing");
    if (shown !== null) player.inspect(label, shown, box().shownView);
    const checks = document.getElementById("rpChecks") as Viewed | null;
    if (checks !== null)
      marks.inspect(`marks, ${label}`, checks, checks.shownView);
  };
  document
    .querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]')
    ?.click();
  await settle();
  let replayChosen = false;
  for (const scenario of (model.scenarios ?? []) as unknown as Scenario[]) {
    if (only !== undefined && !only(scenario)) continue;
    const key = runKeyOf(scenario);
    window.openScenarioByKey(key);
    await settle();
    if (!replayChosen) {
      const button = document.querySelector<HTMLElement>(
        '#ucViewSwitch [data-view="replay"]',
      );
      if (button === null || button.hidden) continue;
      button.click();
      await settle();
      replayChosen = true;
    }
    look(`${key} opened`);
    const position = () =>
      (document.getElementById("rpPos")?.textContent ?? "0 / 0")
        .split(" / ")
        .map(Number);
    for (
      let guard = 0;
      guard < 200 &&
      document.getElementById("rpPos") !== null &&
      position()[0]! < position()[1]!;
      guard++
    ) {
      document.getElementById("rpNext")?.click();
      await settle();
      look(`${key} next ${guard}`);
    }
    for (const selector of [".rp-step:not(:disabled)", ".rp-gesture"]) {
      for (
        let index = 0;
        index < document.querySelectorAll(selector).length;
        index++
      ) {
        document.querySelectorAll<HTMLElement>(selector)[index]?.click();
        await settle();
        look(`${key} ${selector} ${index}`);
      }
    }
    const bar = document.getElementById("rpBar");
    if (bar !== null) {
      bar.getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        right: 1000,
        bottom: 10,
        width: 1000,
        height: 10,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      for (let x = 0; x <= 1000; x += 10) {
        bar.dispatchEvent(
          new window.MouseEvent("mousemove", { clientX: x, bubbles: true }),
        );
        look(`${key} bar at ${x}`);
      }
    }
  }
  await close();
}

describe("the guard of the replay: the page shows its screens, all of them, and nothing else", () => {
  it("holds on every replay of the storefront", async () => {
    const player = new ScreenGuard({
      notText: PLAYER_NOT_TEXT,
      outside: "#rpFrame, #rpChecks",
    });
    const marks = new ScreenGuard({ notText: [] });
    await walkReplays(storefront, player, marks);
    expect({ player: player.verdict(), marks: marks.verdict() }).toEqual({
      player: { misses: [], strays: [], unshown: [] },
      marks: { misses: [], strays: [], unshown: [] },
    });
  }, 300_000);

  it("holds on a replay that lost assets, and on a scenario that has none", async () => {
    const model = structuredClone(storefront);
    const runs = (model as unknown as { execution: { byScenario: Runs } })
      .execution.byScenario;
    const [lost, gone] = (
      (model.scenarios ?? []) as unknown as Scenario[]
    ).filter((scenario) => runs[runKeyOf(scenario)]?.replay !== undefined);
    runs[runKeyOf(lost!)]!.replay!.missing = [
      "http://localhost:4320/assets/logo.png",
      "http://localhost:4320/assets/font.woff2",
    ];
    delete runs[runKeyOf(gone!)]!.replay;
    const player = new ScreenGuard({
      notText: [...PLAYER_NOT_TEXT, /^(legend|steps|poster|controls|frames)\./],
      outside: "#rpFrame, #rpChecks",
    });
    await walkReplays(
      model,
      player,
      new ScreenGuard({ notText: [/./] }),
      (scenario) => scenario === lost || scenario === gone,
    );
    expect(player.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 120_000);
});
