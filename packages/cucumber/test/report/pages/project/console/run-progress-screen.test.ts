import { describe, expect, it } from "vitest";
import type { RunProgressText } from "../../../../../src/report/pages/project/console/run-progress-view";
import {
  progressApproximately,
  progressDurationSaid,
  progressFractionOf,
  progressScenarioWeightOf,
  progressSharesOf,
  runProgressScreenOf,
  runProgressStopOf,
  type ProgressState,
} from "../../../../../src/report/pages/project/console/run-progress-view";

const words: RunProgressText = {
  up: "Up…",
  scenarios: "Scenarios {done} / {total}",
  down: "Down…",
  remaining: "~{time} left",
  slower: "slower",
  stoppedAfter: "stopped after {elapsed}",
  stoppedAfterOf: "stopped after {elapsed} of ~{expected}",
};
const known = {
  phases: ["up", "scenarios", "down"],
  expected: { up: 120_000, scenarios: 50_000, down: 10_000 },
};
const unknown = {
  phases: ["up", "scenarios", "down"],
  expected: { up: 120_000 },
};
const state = (more: Partial<ProgressState> = {}): ProgressState => ({
  plan: known,
  current: null,
  since: 0,
  startedAt: 0,
  done: 0,
  doneWeight: 0,
  scenarios: null,
  reached: {},
  ...more,
});

describe("the segments of the bar", () => {
  it("sizes each phase by its usual duration, or by default shares", () => {
    expect([
      progressSharesOf(known),
      progressSharesOf({
        phases: ["up", "scenarios", "down"],
        expected: { up: 0, scenarios: 0.4, down: 7 },
      }),
      progressSharesOf(unknown),
    ]).toEqual([
      { up: 120_000, scenarios: 50_000, down: 10_000 },
      { up: 1, scenarios: 1, down: 7 },
      { up: 25, scenarios: 65, down: 10 },
    ]);
  });
});

describe("how far a phase went", () => {
  it("counts the scenarios by their weight or their number, and a timed phase by its time, capped", () => {
    const scenarios = { total: 4, weights: {}, weight: 0 };
    expect([
      progressFractionOf(state(), "scenarios", 0),
      progressFractionOf(
        state({ scenarios: { ...scenarios, total: 0 } }),
        "scenarios",
        0,
      ),
      progressFractionOf(state({ scenarios, done: 1 }), "scenarios", 0),
      progressFractionOf(state({ scenarios, done: 6 }), "scenarios", 0),
      progressFractionOf(
        state({
          scenarios: { ...scenarios, weight: 40_000 },
          done: 1,
          doneWeight: 10_000,
        }),
        "scenarios",
        0,
      ),
      progressFractionOf(
        state({
          scenarios: { ...scenarios, weight: 40_000 },
          doneWeight: 90_000,
        }),
        "scenarios",
        0,
      ),
      progressFractionOf(state({ since: 1_000 }), "up", 61_000),
      progressFractionOf(state({ since: 0 }), "up", 500_000),
      progressFractionOf(state({ plan: unknown }), "down", 9_000),
    ]).toEqual([0, 0, 0.25, 1, 0.25, 1, 0.5, 0.95, null]);
  });
});

describe("the bar at a moment", () => {
  it("advances the phase going on, says it and the time left", () => {
    expect([
      runProgressScreenOf(state(), 5_000, words),
      runProgressScreenOf(state({ current: "up", since: 0 }), 60_000, words),
      runProgressScreenOf(
        state({ current: "up", since: 0, reached: { up: 0.9 } }),
        60_000,
        words,
      ),
      runProgressScreenOf(state({ current: "up", since: 0 }), 200_000, words),
      runProgressScreenOf(
        state({
          current: "scenarios",
          since: 0,
          scenarios: { total: 3, weights: {}, weight: 0 },
          done: 1,
        }),
        999_999,
        words,
      ),
      runProgressScreenOf(state({ current: "down", since: 0 }), 5_000, words),
    ]).toEqual([
      { current: null, reached: {}, caption: "", left: "~< 1 s left" },
      {
        current: { phase: "up", width: 50, pulse: false },
        reached: { up: 0.5 },
        caption: "Up…",
        left: "~2 min left",
      },
      {
        current: { phase: "up", width: 90, pulse: false },
        reached: { up: 0.9 },
        caption: "Up…",
        left: "~2 min left",
      },
      {
        current: { phase: "up", width: 95, pulse: false },
        reached: { up: 0.95 },
        caption: "Up… — slower",
        left: "~1 min left",
      },
      {
        current: { phase: "scenarios", width: 33.33333333333333, pulse: false },
        reached: { scenarios: 1 / 3 },
        caption: "Scenarios 1 / 3",
        left: "~50 s left",
      },
      {
        current: { phase: "down", width: 50, pulse: false },
        reached: { down: 0.5 },
        caption: "Down…",
        left: "~10 s left",
      },
    ]);
  });

  it("pulses where the time is not known, says no time left, and asks for the total it lacks", () => {
    expect([
      runProgressScreenOf(
        state({
          plan: unknown,
          current: "down",
          since: 0,
          reached: { down: 0.3 },
        }),
        5_000,
        words,
      ),
      runProgressScreenOf(
        state({ plan: unknown, current: "scenarios", since: 0 }),
        5_000,
        words,
      ),
      runProgressScreenOf(
        state({
          plan: { phases: ["up"], expected: {} },
          current: "up",
          since: 0,
        }),
        500_000,
        words,
      ),
    ]).toEqual([
      {
        current: { phase: "down", width: 0, pulse: true },
        reached: { down: 0.3 },
        caption: "Down…",
        left: "",
      },
      {
        current: { phase: "scenarios", width: 0, pulse: false },
        reached: { scenarios: 0 },
        caption: "Scenarios 0 / ?",
        left: "",
      },
      {
        current: { phase: "up", width: 0, pulse: true },
        reached: {},
        caption: "Up…",
        left: "",
      },
    ]);
  });
});

describe("a duration said by the bar", () => {
  it("says a duration, and one rounded up", () => {
    expect({
      said: [
        0, 400, 499, 500, 1_000, 59_400, 59_600, 60_000, 61_000, 65_000,
        125_400, -3_000,
      ].map(progressDurationSaid),
      approximately: [
        0, 1, 10_000, 10_001, 59_000, 59_999, 60_000, 89_999, 90_000, 150_000,
      ].map(progressApproximately),
    }).toEqual({
      said: [
        "< 1 s",
        "< 1 s",
        "< 1 s",
        "1 s",
        "1 s",
        "59 s",
        "1 min",
        "1 min",
        "1 min 01",
        "1 min 05",
        "2 min 05",
        "< 1 s",
      ],
      approximately: [
        "< 1 s",
        "10 s",
        "10 s",
        "20 s",
        "1 min",
        "1 min",
        "1 min",
        "1 min",
        "2 min",
        "3 min",
      ],
    });
  });
});

describe("a run stopped, on the bar", () => {
  it("says how long it ran, of how long it should have, on a failure or a stop asked", () => {
    expect([
      runProgressStopOf(
        state({ current: "up", startedAt: 1_000 }),
        61_000,
        words,
        true,
      ),
      runProgressStopOf(
        state({ plan: unknown, current: "up", startedAt: 0 }),
        5_000,
        words,
        true,
      ),
      runProgressStopOf(
        state({ current: "scenarios", startedAt: 0 }),
        125_000,
        words,
        false,
      ),
    ]).toEqual([
      { caption: null, left: "stopped after 1 min of ~3 min" },
      { caption: null, left: "stopped after 5 s" },
      { caption: "", left: "stopped after 2 min 05" },
    ]);
  });
});

describe("the weight of a scenario done", () => {
  it("weighs it by its own weight, else by the fallback, else nothing", () => {
    expect([
      progressScenarioWeightOf(
        {
          total: 2,
          weights: { A: 7_000, Z: 0 },
          fallback: 3_000,
          weight: 10_000,
        },
        "A",
      ),
      progressScenarioWeightOf(
        {
          total: 2,
          weights: { A: 7_000, Z: 0 },
          fallback: 3_000,
          weight: 10_000,
        },
        "Z",
      ),
      progressScenarioWeightOf(
        { total: 2, weights: { A: 7_000 }, fallback: 3_000, weight: 10_000 },
        "B",
      ),
      progressScenarioWeightOf({ total: 2, weights: {}, weight: 0 }, "B"),
    ]).toEqual([7_000, 0, 3_000, 0]);
  });
});
