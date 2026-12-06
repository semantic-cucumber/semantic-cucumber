import { describe, expect, it } from "vitest";
import type { ApplicationExchanges } from "../../../src/model/judgements/application/application-exchanges";
import type { ArrowProof } from "../../../src/model/judgements/application/arrow-proof";
import type { CrossingChain } from "../../../src/model/judgements/application/crossing-scenarios";
import type { MapService } from "../../../src/report/pages/application/map/application-map";
import { mapPageOf } from "../pages/application/home/map-page";
import { textsIn } from "../texts-in-english";
import type { ExpectedRoute } from "../../../src/model/judgements/application/http-links";
import { openPage } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of an application's map: its section, its drawing, every panel its script fills, the Box's head.
const NOT_TEXT = [
  /\.(kind|mark|hue|verdict|level|dot|id|depth|placeholder|value|status|index|icon|left|top|nature|key|of|href)$/,
  /\.differences\.items\.\d+\.path$/,
  /\.mark\.(numbered|lit)$/,
  /\.lines\.\d+\.path$/,
  /^board\.(kinds\.label|drawing\.title)$/,
];
const route = (
  system: string,
  written: string,
  calls?: ExpectedRoute["calls"],
): ExpectedRoute => ({
  system,
  method: written.split(" ")[0]!,
  path: written.split(" ")[1]!,
  ...(calls === undefined ? {} : { calls }),
});
const service = (name: string, measured = true) => ({
  name,
  measured,
  emits: 0,
  receives: 0,
});
const sample = {
  scenario: "Reserves the stock",
  url: "http://inventory/reservations",
  body: '{"sku":"A1"}',
  status: 201,
  response: '{"id":7}',
};

const shop: ApplicationExchanges = {
  services: [
    { ...service("storefront"), front: true as const },
    service("orders"),
    service("catalog"),
    service("inventory"),
    service("shipping"),
    service("customers"),
    service("ledger", false),
  ],
  edges: [
    {
      eventId: "OrderConfirmed",
      fromService: "orders",
      toService: "shipping",
      toScenarios: 2,
    },
    {
      eventId: "OrderConfirmed",
      fromService: "orders",
      toService: "customers",
      toScenarios: 1,
    },
    {
      eventId: "ParcelShipped",
      fromService: "shipping",
      toService: "storefront",
      toScenarios: 1,
    },
  ],
  loose: [{ eventId: "OrderArchived", fromService: "orders" }],
  incoming: [
    {
      toService: "inventory",
      producer: "warehouse",
      eventIds: ["StockCounted", "StockLost"],
    },
    { toService: "shipping", producer: "orders", eventIds: ["OrderRefunded"] },
    { toService: "storefront", eventIds: ["NewsletterAsked"] },
  ],
  http: {
    links: [
      {
        fromService: "orders",
        toService: "catalog",
        routes: [
          route("catalog", "GET /products/:sku", {
            count: 3,
            scenarios: ["a.feature:2|a", "b.feature:4|b"],
          }),
          route("catalog", "GET /categories", { count: 0, scenarios: [] }),
        ],
        suspect: false,
        unplayed: [route("catalog", "GET /categories")],
      },
      {
        fromService: "orders",
        toService: "inventory",
        routes: [
          route("inventory", "POST /reservations", {
            count: 1,
            scenarios: ["c.feature:6|c"],
            samples: [sample],
          }),
          route("inventory", "POST /releases"),
        ],
        suspect: false,
        unmeasured: {
          routes: [route("inventory", "POST /releases")],
          why: { cause: "partialRun", played: 4, total: 9 },
        },
      },
      {
        fromService: "shipping",
        toService: "customers",
        routes: [route("platform", "GET /health")],
        suspect: true,
        unplayed: [],
      },
      {
        fromService: "storefront",
        toService: "orders",
        routes: [
          route("orders", "POST /orders"),
          route("payments", "POST /payments"),
        ],
        suspect: false,
      },
    ],
    outside: [
      {
        fromService: "shipping",
        system: "carrier",
        routes: [route("carrier", "POST /labels")],
        sure: true,
      },
      {
        fromService: "orders",
        system: "mailer",
        routes: [route("mailer", "POST /mails")],
        sure: false,
      },
    ],
    ambiguous: [
      {
        fromService: "storefront",
        route: route("platform", "GET /status"),
        servers: ["catalog", "customers"],
      },
      {
        fromService: "storefront",
        route: route("platform", "GET /version"),
        servers: ["customers", "inventory"],
      },
    ],
    spread: [
      {
        fromService: "storefront",
        system: "payments",
        toServices: ["orders", "ledger"],
      },
      {
        fromService: "orders",
        system: "payments",
        toServices: ["orders", "ledger"],
      },
    ],
    flows: [
      [],
      [
        {
          arrow: 1,
          route: route("inventory", "POST /reservations"),
          useCases: ["reserve stock"],
          depth: 0,
        },
        {
          fromService: "inventory",
          toService: "shipping",
          eventId: "StockReserved",
          useCases: ["prepare parcel", "notify"],
          depth: 1,
        },
        {
          arrow: 4,
          route: route("carrier", "POST /labels"),
          useCases: [],
          depth: 2,
        },
      ],
    ],
    causes: [
      [
        [
          {
            arrow: 3,
            route: route("orders", "POST /orders"),
            useCases: ["place order"],
            depth: 0,
          },
          {
            fromService: "orders",
            toService: "shipping",
            eventId: "OrderConfirmed",
            useCases: [],
            depth: 1,
          },
        ],
        [
          {
            fromService: "orders",
            toService: "shipping",
            eventId: "OrderConfirmed",
            useCases: [],
            depth: 0,
          },
        ],
      ],
      [
        [
          {
            fromService: "shipping",
            toService: "storefront",
            eventId: "ParcelShipped",
            useCases: [],
            depth: 0,
          },
        ],
      ],
    ],
    uncalled: [
      {
        toService: "customers",
        routes: [
          {
            method: "POST",
            path: "/customers/{id}/erase",
            scenarios: [
              "erase.feature:3|Erases a customer",
              "erase.feature:9|Erases a customer",
              "erase.feature:15|Keeps the invoices",
            ],
          },
          { method: "GET", path: "/customers", scenarios: [] },
        ],
      },
    ],
  },
};

const project = (name: string) => ({
  id: name,
  name,
  path: `/work/${name}`,
  live: true,
  current: false,
  application: "Shop",
});
const services: MapService[] = shop.services.map((each, index) => ({
  project: project(each.name),
  index,
}));
const callScenario = (title: string, status: string | undefined, routes: string[], service = "orders") => ({
  service,
  address: `${title.toLowerCase().replace(/ /g, "-")}.feature:3`,
  title,
  ...(status === undefined ? {} : { status }),
  actor: { name: "a clerk", kind: "human" },
  routes,
});
const callScenarios = [
  [
    callScenario("Shows a product", "passed", ["GET /products/:sku"]),
    callScenario("Shows a missing product", "failed", ["GET /products/:sku"]),
  ],
  Array.from({ length: 12 }, (_, at) =>
    callScenario(`Reserves batch ${at}`, at % 3 === 0 ? "failed" : at % 3 === 1 ? "passed" : undefined, ["POST /reservations"]),
  ),
];
const chains: CrossingChain[] = [
  {
    eventId: "OrderConfirmed",
    route: ["orders", "shipping", "storefront"],
    events: ["OrderConfirmed", "ParcelShipped"],
    hops: [
      { fromService: "orders", toService: "shipping", eventId: "OrderConfirmed" },
      { fromService: "shipping", toService: "storefront", eventId: "ParcelShipped" },
    ],
    tree: [{ hop: 0, onward: [{ hop: 1, onward: [] }] }],
    shape: { service: "orders", onward: [{ service: "shipping", onward: [{ service: "storefront", onward: [] }] }, { service: "warehouse", onward: [], cycle: true }] },
    loose: false,
    scenarios: [
      { service: "orders", address: "confirm.feature:3", title: "Confirms an order", status: "passed", actor: { name: "a clerk", kind: "human" } },
      { service: "orders", address: "confirm.feature:9", title: "Confirms a counted order", received: { event: "StockCounted", outside: true } },
    ],
  },
  {
    eventId: "OrderArchived",
    route: ["orders"],
    events: ["OrderArchived"],
    hops: [],
    tree: [],
    shape: { service: "orders", onward: [] },
    loose: true,
    scenarios: [{ service: "orders", address: "archive.feature:3", title: "Archives", status: "failed", actor: { name: "nightly", kind: "cron" } }],
  },
];
const proofs: ArrowProof[] = [
  {
    fromService: "orders",
    toService: "shipping",
    eventId: "OrderConfirmed",
    level: "content",
    deciding: [],
    receivers: [
      { title: "Prepares the parcel", useCases: ["prepare parcel"], status: "credible", mismatches: [], received: '{"id":7}', nearest: '{"id":7}' },
      { title: "Prepares a gift", useCases: ["prepare parcel"], status: "hypothetical", mismatches: [{ kind: "missing", path: "total", expected: "12" }], received: '{"id":8}' },
    ],
  },
];
const arrows = [
  { fromService: "shipping", toService: "storefront", eventId: "ParcelShipped", published: '{"id":1}', receivers: 1 },
  { fromService: "orders", eventId: "OrderArchived", published: "archived", receivers: 0 },
];

describe("the guard of an application's map: the page shows the view, all of it, and nothing else", () => {
  it("holds on its section and its drawing, whatever nature is shown", async () => {
    const guard = new ScreenGuard({
      notText: NOT_TEXT,

    });
    const views = {
      "a busy map, english": {
        view: {
          services,
          chains,
          exchanges: shop,
          arrows,
          callScenarios,
          proofs,
          application: "Shop",
        },
        locale: "en" as const,
      },
      "a busy map, french": {
        view: { services, chains: [], exchanges: shop, arrows: [] },
        locale: "fr" as const,
      },
      "an empty map": {
        view: {
          services: [],
          chains: [],
          exchanges: { services: [service("orders")], edges: [], loose: [] },
          arrows: [],
        },
        locale: "en" as const,
      },
    };
    for (const [label, { view, locale }] of Object.entries(views)) {
      const { document, close } = await openPage(
        mapPageOf(view, { locale }),
        "http://localhost/applications/Shop/",
      );
      const board = document.getElementById("amapBoard") as
        (HTMLElement & { shownView?: unknown }) | null;
      // The view the desk was drawn from, its texts read in the page's language, then what each gesture told.
      const viewOf = () =>
        textsIn(
          board?.shownView ??
            (JSON.parse(document.getElementById("deskView")!.textContent!) as { map: { screen: unknown } }).map.screen,
          locale,
        );
      const inspect = (state: string) => {
        guard.inspect(
          `${label} ${state}`,
          document.getElementById("exchanges")!,
          viewOf(),
        );
        const stage = document.getElementById("amapStage");
        if (stage) guard.inspect(`${label} ${state} stage`, stage, viewOf());
      };
      inspect("loaded");
      const window = document.defaultView as unknown as typeof globalThis;
      const clickEach = (selector: string, state: string, within?: (at: number) => void) => {
        document.querySelectorAll<HTMLElement>(selector).forEach((element, at) => {
          element.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
          inspect(`${state} ${at}`);
          within?.(at);
        });
      };
      const inPanel = (selector: string, state: string) =>
        document.querySelectorAll<HTMLElement>(`#amapArrow ${selector}`).forEach((element, at) => {
          element.click();
          inspect(`${state} ${at}`);
        });
      clickEach(".amap-map .call", "the call", (at) => {
        inPanel(".call-route", `the call ${at}, its route`);
        inPanel(".amap-sc", `the call ${at}, its scenario`);
        const filter = document.querySelector<HTMLInputElement>("#amapArrow .amap-filter");
        if (filter) {
          filter.value = "batch 1";
          filter.dispatchEvent(new window.Event("input", { bubbles: true }));
          inspect(`the call ${at}, filtered`);
        }
      });
      clickEach(".amap-map .route", "the route");
      clickEach(".amap-map .edge", "the event arrow", (at) => {
        inPanel(".amap-sc", `the event arrow ${at}, its scenario`);
        const receiver = document.querySelector<HTMLDetailsElement>("#amapArrow .amap-receiver");
        if (receiver) {
          receiver.open = true;
          document.querySelectorAll<HTMLElement>(".amap-map .edge")[at]!.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
          inspect(`the event arrow ${at}, told again`);
        }
      });
      clickEach(".amap-map .trunk", "the trunk", (at) => inPanel(".amap-service-link", `the trunk ${at}, its branch`));
      clickEach(".amap-map .node", "the service", (at) => {
        inspect(`the service ${at}, clicked again`);
      });
      clickEach(".amap-map .routes-more", "the busy arrow's routes");
      const holes = document.getElementById("amapHolesButton");
      if (holes) {
        holes.click();
        inspect("the holes");
        inPanel(".amap-hole", "the hole");
      }
      clickEach(".amap-map .edge", "the event arrow to open", () => {
        const opener = document.querySelector<HTMLElement>("#amapArrow .amap-open");
        if (!opener) return;
        opener.click();
        inspect("its Box");
        document.getElementById("amapNext")?.click();
        inspect("its Box, the next scenario");
      });
      clickEach(".amap-map .call", "the call to open", () => {
        document.querySelector<HTMLElement>("#amapArrow .amap-open")?.click();
        inspect("its Box");
      });
      const full = document.querySelector<HTMLElement>('[data-zoom="full"]');
      if (full) {
        full.click();
        inspect("full screen");
        full.click();
        inspect("full screen left");
      }
      clickEach(".amap-map .incoming", "the arrow from outside");
      clickEach(".amap-map .uncalled", "the unknown caller");
      for (const kind of ["http", "event", "all"]) {
        const button = document.querySelector<HTMLElement>(
          `.amap-kinds [data-kind="${kind}"]`,
        );
        if (!button) continue;
        button.click();
        inspect(`showing ${kind}`);
      }
      await close();
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);
});
