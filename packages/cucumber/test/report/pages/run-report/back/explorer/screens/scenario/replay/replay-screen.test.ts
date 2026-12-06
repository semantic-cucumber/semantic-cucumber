import { describe, expect, it } from "vitest";
import {
  replayMarksScreenOf,
  replayScreenOf,
  type ReplayLocatorReading,
  type ReplayReading,
  type ReplayScenarioReading,
} from "../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/replay-screen-view";

const labels = {
  targetSaid: (locator: ReplayLocatorReading | undefined) =>
    locator === undefined
      ? undefined
      : `the ${locator.kind} ${locator.name ?? locator.value ?? "?"}`,
  targetName: (locator: ReplayLocatorReading | undefined) =>
    locator === undefined || locator.kind === "css"
      ? undefined
      : locator.kind === "role"
        ? locator.name
        : locator.value,
  displayedAddress: (url: string) => url.replace(/^https?:\/\//, ""),
  gestureMeaning: (locator: ReplayLocatorReading | undefined) =>
    locator?.name === "Confirm"
      ? { verb: "confirms", target: "the dialog Edit" }
      : undefined,
};

const scenario: ReplayScenarioReading = {
  feature: "features/storefront/checkout.feature",
  label: "checks out a cart",
  scenario: "Checks out <n> items",
  gherkin: [
    { text: "a customer with a cart", role: "context" },
    { text: "the customer opens the cart", role: "action" },
    { text: "the customer confirms the order", role: "action" },
    {
      text: "the cart is told it was emptied",
      role: "outcome",
      systems: [{ key: "cart-socket", family: "push" }],
    },
    { text: "the order is shown", role: "outcome" },
    {
      text: "the stock is reserved",
      role: "outcome",
      systems: [{ key: "stock", family: "database" }],
    },
    { text: "a note is kept" },
    { text: "an event arrives", role: "action" },
  ],
};

const replay: ReplayReading = {
  frames: [
    {
      step: 1,
      moment: "gesture",
      url: "about:blank",
      gesture: {
        verb: "navigate",
        value: "http://localhost:4320/cart",
        target: {},
      },
    },
    {
      step: 1,
      moment: "gesture",
      url: "http://localhost:4320/cart",
      gesture: {
        verb: "fill",
        value: "",
        target: { nodeId: 41 },
        targetLocator: { kind: "label", value: "Coupon" },
      },
    },
    {
      step: 2,
      moment: "gesture",
      url: "http://localhost:4320/cart",
      gesture: {
        verb: "click",
        target: { box: { x: 10, y: 20, width: 80, height: 24 } },
        targetLocator: { kind: "role", role: "button", name: "Confirm" },
      },
    },
    {
      step: 2,
      moment: "gesture",
      url: "http://localhost:4320/cart",
      gesture: {
        verb: "hover",
        target: { nodeId: 57 },
        targetLocator: { kind: "role", role: "button", name: "Pay" },
      },
    },
    {
      step: 4,
      moment: "outcome",
      url: "https://shop.example/orders/7?tab=summary",
    },
    {
      step: 4,
      moment: "outcome",
      url: "https://shop.example/orders/7?tab=summary",
      failed: true,
    },
    {
      step: 7,
      moment: "gesture",
      url: "https://shop.example/orders/7",
      gesture: {
        verb: "receive",
        value: "order.shipped",
        channel: "orders",
        target: {},
      },
    },
    {
      step: 7,
      moment: "gesture",
      url: "https://shop.example/orders/7",
      gesture: { verb: "receive", value: "stock.low", target: {} },
    },
    {
      step: 7,
      moment: "gesture",
      url: "https://shop.example/orders/7",
      gesture: {
        verb: "dragTo",
        target: { nodeId: 80 },
        targetLocator: { kind: "css", value: ".card" },
        destinationLocator: { kind: "testId", value: "done" },
      },
    },
    {
      step: 7,
      moment: "gesture",
      url: "https://shop.example/orders/7",
      gesture: {
        verb: "scroll",
        target: { nodeId: 81 },
        targetLocator: { kind: "text", value: "" },
      },
    },
    {
      step: 7,
      moment: "gesture",
      url: "https://shop.example/orders/7",
      gesture: { verb: "navigate", target: {} },
    },
    { step: 12, moment: "outcome", url: "https://shop.example/" },
  ],
  missing: [
    "http://localhost:4320/assets/logo.png",
    "http://localhost:4320/assets/font.woff2",
  ],
};

const observed = [
  { system: "cart-socket:cart.emptied" },
  { system: "cart-socket:cart.emptied" },
  { system: "cart-socket:cart.count" },
  { system: "stock:reserved" },
];

describe("the screen of the replay", () => {
  it("says a scenario without a replay has none, and offers its Box", () => {
    expect(replayScreenOf(scenario, null, observed, labels)).toEqual({
      kind: "none",
      text: { key: "view.noReplay" },
      seeBox: { key: "view.seeBox" },
    });
  });

  it("says the legend, the missing assets, the steps, the poster, the controls and every frame of a replay", () => {
    expect(replayScreenOf(scenario, replay, observed, labels)).toEqual({
      kind: "player",
      legend: {
        real: { key: "replay.legend.real" },
        checked: { key: "replay.legend.checked" },
        illustrative: { key: "replay.legend.illustrative" },
      },
      missing: {
        summary: { key: "replay.missing", params: { count: 2 } },
        urls: [
          "http://localhost:4320/assets/logo.png",
          "http://localhost:4320/assets/font.woff2",
        ],
      },
      steps: [
        {
          keyword: "Given",
          role: "context",
          text: "a customer with a cart",
          count: null,
          mark: null,
          frame: null,
          gestures: [],
          assertion: null,
        },
        {
          keyword: "When",
          role: "action",
          text: "the customer opens the cart",
          count: 2,
          mark: null,
          frame: 0,
          gestures: [
            {
              frame: 0,
              caption: { list: [
                  { key: "replay.verb.navigate" },
                  {
                    key: "replay.value",
                    params: { value: "localhost:4320/cart" },
                  },
                ], as: 'dots' },
            },
            {
              frame: 1,
              caption: { list: [
                  { key: "replay.verb.fill" },
                  "the label Coupon",
                  { key: "replay.value", params: { value: "" } },
                ], as: 'dots' },
            },
          ],
          assertion: "When the customer opens the cart",
        },
        {
          keyword: "And",
          role: "action",
          text: "the customer confirms the order",
          count: 2,
          mark: null,
          frame: 2,
          gestures: [
            {
              frame: 2,
              caption: { list: ["confirms", "the dialog Edit"], as: 'dots' },
            },
            {
              frame: 3,
              caption: { list: [{ key: "replay.verb.hover" }, "the role Pay"], as: 'dots' },
            },
          ],
          assertion: "When the customer confirms the order",
        },
        {
          keyword: "Then",
          role: "outcome",
          text: "the cart is told it was emptied",
          count: null,
          mark: {
            label: { key: "replay.sentByPage" },
            hint: { key: "replay.sentByPageHint" },
          },
          frame: 3,
          gestures: [],
          assertion: null,
        },
        {
          keyword: "And",
          role: "outcome",
          text: "the order is shown",
          count: 2,
          mark: null,
          frame: 4,
          gestures: [],
          assertion: "Then the order is shown",
        },
        {
          keyword: "And",
          role: "outcome",
          text: "the stock is reserved",
          count: null,
          mark: {
            label: { key: "replay.offScreen" },
            hint: { key: "replay.offScreenHint" },
          },
          frame: null,
          gestures: [],
          assertion: null,
        },
        {
          keyword: "*",
          role: null,
          text: "a note is kept",
          count: null,
          mark: null,
          frame: null,
          gestures: [],
          assertion: null,
        },
        {
          keyword: "When",
          role: "action",
          text: "an event arrives",
          count: 5,
          mark: null,
          frame: 6,
          gestures: [
            {
              frame: 6,
              caption: { list: [
                  {
                    key: "replay.messageReceived",
                    params: { channel: "orders" },
                  },
                  { key: "replay.value", params: { value: "order.shipped" } },
                ], as: 'dots' },
            },
            {
              frame: 7,
              caption: { list: [
                  { key: "replay.eventReceived" },
                  { key: "replay.value", params: { value: "stock.low" } },
                ], as: 'dots' },
            },
            {
              frame: 8,
              caption: { list: [
                  { key: "replay.verb.dragTo" },
                  "the css .card",
                  {
                    key: "replay.towards",
                    params: { destination: "the testId done" },
                  },
                ], as: 'dots' },
            },
            {
              frame: 9,
              caption: { list: ["scroll", "the text "], as: 'dots' },
            },
            {
              frame: 10,
              caption: { list: [
                  { key: "replay.verb.navigate" },
                  { key: "replay.value", params: { value: "" } },
                ], as: 'dots' },
            },
          ],
          assertion: "When an event arrives",
        },
      ],
      poster: {
        label: { key: "replay.playScenario" },
        feature: "checkout",
        title: "Checks out a cart",
      },
      controls: {
        play: { key: "replay.play" },
        pause: { key: "replay.pause" },
        previous: { key: "replay.previousImage" },
        previousHint: { key: "replay.previousImageHint" },
        next: { key: "replay.nextGesture" },
        nextHint: { key: "replay.nextGestureHint" },
        drop: { key: "replay.drop" },
      },
      frames: [
        {
          now: { keyword: "When", text: "the customer opens the cart" },
          caption: { list: [
              { key: "replay.verb.navigate" },
              { key: "replay.value", params: { value: "localhost:4320/cart" } },
            ], as: 'dots' },
          address: "about:blank",
          position: "1 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: null,
        },
        {
          now: { keyword: "When", text: "the customer opens the cart" },
          caption: { list: [
              { key: "replay.verb.fill" },
              "the label Coupon",
              { key: "replay.value", params: { value: "" } },
            ], as: 'dots' },
          address: "localhost:4320/cart",
          position: "2 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: { list: [{ key: "replay.verb.fill" }, "Coupon"], as: 'dots' },
        },
        {
          now: { keyword: "When", text: "the customer confirms the order" },
          caption: { list: ["confirms", "the dialog Edit"], as: 'dots' },
          address: "localhost:4320/cart",
          position: "3 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: { list: [{ key: "replay.verb.click" }, "Confirm"], as: 'dots' },
        },
        {
          now: { keyword: "When", text: "the customer confirms the order" },
          caption: { list: [
              { key: "replay.verb.hover" },
              "the role Pay",
              {
                key: "replay.sends",
                params: {
                  message: {
                    key: "replay.value",
                    params: { value: "cart.emptied" },
                  },
                  channel: "cart-socket",
                },
              },
              {
                key: "replay.sends",
                params: {
                  message: {
                    key: "replay.value",
                    params: { value: "cart.count" },
                  },
                  channel: "cart-socket",
                },
              },
            ], as: 'dots' },
          address: "localhost:4320/cart",
          position: "4 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: { list: [{ key: "replay.verb.hover" }, "Pay"], as: 'dots' },
        },
        {
          now: { keyword: "Then", text: "the order is shown" },
          caption: { list: [{ key: "replay.checkedOnScreen" }], as: 'dots' },
          address: "shop.example/orders/7?tab=summary",
          position: "5 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: null,
        },
        {
          now: { keyword: "Then", text: "the order is shown" },
          caption: { list: [{ key: "replay.failsHere" }], as: 'dots' },
          address: "shop.example/orders/7?tab=summary",
          position: "6 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: null,
        },
        {
          now: { keyword: "When", text: "an event arrives" },
          caption: { list: [
              { key: "replay.messageReceived", params: { channel: "orders" } },
              { key: "replay.value", params: { value: "order.shipped" } },
            ], as: 'dots' },
          address: "shop.example/orders/7",
          position: "7 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: null,
        },
        {
          now: { keyword: "When", text: "an event arrives" },
          caption: { list: [
              { key: "replay.eventReceived" },
              { key: "replay.value", params: { value: "stock.low" } },
            ], as: 'dots' },
          address: "shop.example/orders/7",
          position: "8 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: null,
        },
        {
          now: { keyword: "When", text: "an event arrives" },
          caption: { list: [
              { key: "replay.verb.dragTo" },
              "the css .card",
              {
                key: "replay.towards",
                params: { destination: "the testId done" },
              },
            ], as: 'dots' },
          address: "shop.example/orders/7",
          position: "9 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: { list: [{ key: "replay.verb.dragTo" }], as: 'dots' },
        },
        {
          now: { keyword: "When", text: "an event arrives" },
          caption: { list: ["scroll", "the text "], as: 'dots' },
          address: "shop.example/orders/7",
          position: "10 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: { list: ["scroll"], as: 'dots' },
        },
        {
          now: { keyword: "When", text: "an event arrives" },
          caption: { list: [
              { key: "replay.verb.navigate" },
              { key: "replay.value", params: { value: "" } },
            ], as: 'dots' },
          address: "shop.example/orders/7",
          position: "11 / 12",
          ended: false,
          playTitle: { key: "replay.playPauseHint" },
          target: null,
        },
        {
          now: null,
          caption: { list: [{ key: "replay.checkedOnScreen" }], as: 'dots' },
          address: "shop.example/",
          position: "12 / 12",
          ended: true,
          playTitle: { key: "replay.replayHint" },
          target: null,
        },
      ],
    });
  });

  it("says no asset is missing, an empty poster when nothing names the scenario, and a single frame that is the last", () => {
    expect(
      replayScreenOf(
        { gherkin: [{ text: "the home page is shown", role: "outcome" }] },
        {
          frames: [
            { step: 0, moment: "outcome", url: "http://localhost:4320/" },
          ],
          missing: [],
        },
        [],
        labels,
      ),
    ).toEqual({
      kind: "player",
      legend: {
        real: { key: "replay.legend.real" },
        checked: { key: "replay.legend.checked" },
        illustrative: { key: "replay.legend.illustrative" },
      },
      missing: null,
      steps: [
        {
          keyword: "Then",
          role: "outcome",
          text: "the home page is shown",
          count: 1,
          mark: null,
          frame: 0,
          gestures: [],
          assertion: "Then the home page is shown",
        },
      ],
      poster: { label: { key: "replay.playScenario" }, feature: "", title: "" },
      controls: {
        play: { key: "replay.play" },
        pause: { key: "replay.pause" },
        previous: { key: "replay.previousImage" },
        previousHint: { key: "replay.previousImageHint" },
        next: { key: "replay.nextGesture" },
        nextHint: { key: "replay.nextGestureHint" },
        drop: { key: "replay.drop" },
      },
      frames: [
        {
          now: { keyword: "Then", text: "the home page is shown" },
          caption: { list: [{ key: "replay.checkedOnScreen" }], as: 'dots' },
          address: "localhost:4320/",
          position: "1 / 1",
          ended: true,
          playTitle: { key: "replay.replayHint" },
          target: null,
        },
      ],
    });
  });
});

// A sign-in prepares the actor, as a Given would: the replay passes it, unless the scenario failed there.
describe("the sign-in of an actor in the replay", () => {
  const signingIn: ReplayScenarioReading = {
    gherkin: [{ text: "Ada saves her notes", role: "action" }, { text: "the notes are saved", role: "outcome" }],
  };
  const signIn = (verb: string, value?: string) => ({ step: 0, moment: "gesture", url: "http://localhost/app", signingIn: "Ada", gesture: { verb, ...(value ? { value } : {}) } });
  const playerOf = (frames: ReplayReading["frames"]) => {
    const screen = replayScreenOf(signingIn, { missing: [], frames }, [], labels);
    if (screen.kind !== "player") throw new Error("a replay");
    return screen;
  };
  const shownOf = (screen: ReturnType<typeof playerOf>) =>
    screen.frames.map((frame) => ({ caption: frame.caption, position: frame.position, ended: frame.ended, skipped: frame.skipped, target: frame.target }));

  it("passes its frames, and counts and ends on those of the act", () => {
    const screen = playerOf([
      signIn("navigate", "http://localhost/app"),
      signIn("fill", "Ada"),
      { step: 0, moment: "gesture", url: "http://localhost/app", gesture: { verb: "navigate", value: "http://localhost/notes" } },
      { step: 1, moment: "outcome", url: "http://localhost/notes" },
    ]);

    expect(shownOf(screen).map(({ position, ended, skipped }) => ({ position, ended, skipped }))).toEqual([
      { position: "", ended: false, skipped: true },
      { position: "", ended: false, skipped: true },
      { position: "1 / 2", ended: false, skipped: undefined },
      { position: "2 / 2", ended: true, skipped: undefined },
    ]);
    expect(screen.steps[0]).toMatchObject({ count: 1, frame: 2, gestures: [] });
  });

  // The page the sign-in left was never seen arriving: the act starts from a new tab, and a change of actor is told.
  it("starts an act that navigates first from a new tab, and tells who signed in when a frame was shown before", () => {
    const navigate = (value: string) => ({ step: 0, moment: "gesture", url: "http://localhost/app", gesture: { verb: "navigate", value } });
    const screen = playerOf([
      signIn("navigate", "http://localhost/app"),
      navigate("http://localhost/notes"),
      { step: 1, moment: "outcome", url: "http://localhost/notes" },
      { ...signIn("navigate", "http://localhost/app"), signingIn: "Bob" },
      navigate("http://localhost/notes"),
    ]);

    expect(screen.frames.map((frame) => ({ address: frame.address, afterSignIn: frame.afterSignIn }))).toEqual([
      { address: "localhost/app", afterSignIn: undefined },
      { address: "", afterSignIn: { told: null, newTab: true } },
      { address: "localhost/notes", afterSignIn: undefined },
      { address: "localhost/app", afterSignIn: undefined },
      { address: "", afterSignIn: { told: { key: "replay.signsIn", params: { actor: "Bob" } }, newTab: true } },
    ]);
  });

  it("shows the page the sign-in left when the act first acts on it", () => {
    const screen = playerOf([signIn("navigate", "http://localhost/app"), { step: 0, moment: "gesture", url: "http://localhost/app", gesture: { verb: "click" } }]);

    expect([screen.frames[1]!.address, screen.frames[1]!.afterSignIn]).toEqual(["localhost/app", undefined]);
  });

  it("shows the screen it failed on, said as such, and ends there", () => {
    const screen = playerOf([signIn("navigate", "http://localhost/app"), { step: 0, moment: "outcome", url: "http://localhost/app", signingIn: "Ada", failed: true }]);

    expect(shownOf(screen)[1]).toEqual({
      caption: { list: [{ key: "replay.failsWhileSigningIn", params: { actor: "Ada" } }], as: "dots" },
      position: "1 / 1",
      ended: true,
      skipped: undefined,
      target: null,
    });
    expect(screen.steps[0]).toMatchObject({ count: 1, frame: 1 });
  });
});

describe("the words of a replayed gesture", () => {
  it("words a focus given by its catalog key, as every other gesture", () => {
    const screen = replayScreenOf(
      { gherkin: [{ text: "the customer presses Enter on the search", role: "action" }] },
      {
        frames: [
          {
            step: 0,
            moment: "gesture",
            url: "http://localhost:4320/",
            gesture: { verb: "focus", target: { nodeId: 3 }, targetLocator: { kind: "role", role: "searchbox", name: "Search" } },
          },
        ],
        missing: [],
      },
      [],
      labels,
    );

    expect(screen.kind === "player" ? screen.frames[0]?.target : undefined).toEqual({ list: [{ key: "replay.verb.focus" }, "Search"], as: "dots" });
  });
});

describe("the marks of a replayed frame", () => {
  it("words the first verified and the first read mark of the frame, never a carried one, and tells each the assertion behind it", () => {
    expect(
      replayMarksScreenOf(
        [
          { matched: true, carried: false, step: 4 },
          { matched: true, carried: false, step: 4 },
          { matched: false, carried: false, step: 4 },
          { matched: false, carried: false, step: 4 },
          { matched: true, carried: true, step: 3 },
          { matched: false, carried: true, step: 5 },
          { matched: true, carried: true },
          { matched: true, carried: false, step: 30 },
        ],
        scenario,
      ),
    ).toEqual([
      {
        word: { key: "replay.checked" },
        title: {
          key: "replay.checkedBy",
          params: { assertion: "Then the order is shown" },
        },
      },
      {
        word: null,
        title: {
          key: "replay.checkedBy",
          params: { assertion: "Then the order is shown" },
        },
      },
      {
        word: { key: "replay.zoneRead" },
        title: {
          key: "replay.zoneReadBy",
          params: { assertion: "Then the order is shown" },
        },
      },
      {
        word: null,
        title: {
          key: "replay.zoneReadBy",
          params: { assertion: "Then the order is shown" },
        },
      },
      {
        word: null,
        title: {
          key: "replay.checkedBy",
          params: { assertion: "Then the cart is told it was emptied" },
        },
      },
      {
        word: null,
        title: {
          key: "replay.zoneReadBy",
          params: { assertion: "Then the stock is reserved" },
        },
      },
      { word: null, title: null },
      { word: null, title: null },
    ]);
  });

  it("words a read mark first when the frame verified nothing, and a step with no role by its star", () => {
    expect(
      replayMarksScreenOf(
        [
          { matched: true, carried: true, step: 6 },
          { matched: false, carried: false, step: 6 },
          { matched: true, carried: false, step: 6 },
        ],
        scenario,
      ),
    ).toEqual([
      {
        word: null,
        title: {
          key: "replay.checkedBy",
          params: { assertion: "* a note is kept" },
        },
      },
      {
        word: { key: "replay.zoneRead" },
        title: {
          key: "replay.zoneReadBy",
          params: { assertion: "* a note is kept" },
        },
      },
      {
        word: { key: "replay.checked" },
        title: {
          key: "replay.checkedBy",
          params: { assertion: "* a note is kept" },
        },
      },
    ]);
  });

  it("words every mark placed on what shows instead of an element that showed nothing, verified or read", () => {
    expect(
      replayMarksScreenOf(
        [
          { matched: true, carried: false, step: 4 },
          { matched: true, carried: false, step: 4, unseen: true },
          { matched: false, carried: false, step: 4, unseen: true },
        ],
        scenario,
      ).map(({ word }) => word),
    ).toEqual([{ key: "replay.checked" }, { key: "replay.checkedUnseen" }, { key: "replay.zoneReadUnseen" }]);
  });

  it("says nothing of no mark", () => {
    expect(replayMarksScreenOf([], scenario)).toEqual([]);
  });
});
