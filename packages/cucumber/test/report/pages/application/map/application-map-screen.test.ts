import { describe, expect, it } from "vitest";
import type { ApplicationExchanges } from "../../../../../src/model/judgements/application/application-exchanges";
import { holesButtonOf } from "../../../../../src/report/pages/application/map/panel/service-panel-reading";
import {
  applicationMapScreenOf,
  exchangeMapTextsOf,
  type ApplicationMapScreen,
} from "../../../../../src/report/pages/application/map/application-map-screen-view";
import { textsInEnglish } from "../../../texts-in-english";
import type {
  ExchangeGeometry,
  PlacedBox,
} from "../../../../../src/report/pages/application/map/drawing/exchange-geometry";
import type { ExpectedRoute } from "../../../../../src/model/judgements/application/http-links";

/** The section as an English reader reads it, the application named. */
const screenOf = (...section: Parameters<typeof applicationMapScreenOf>) => textsInEnglish(applicationMapScreenOf(...section)) as ApplicationMapScreen<string>;
const drawingTextsOf = (...drawing: Parameters<typeof exchangeMapTextsOf>) => textsInEnglish(exchangeMapTextsOf(...drawing));

const route = (system: string, written: string): ExpectedRoute => ({
  system,
  method: written.split(" ")[0]!,
  path: written.split(" ")[1]!,
});
const service = (name: string, more: object = {}) => ({
  name,
  measured: true,
  emits: 1,
  receives: 1,
  ...more,
});
const area = { x: 0, y: 0, width: 10, height: 10 };
const box = (name: string, extra: Partial<PlacedBox> = {}): PlacedBox => ({
  name,
  measured: true,
  sub: { emits: 1, receives: 1 },
  ...area,
  ...extra,
});

const small: ApplicationExchanges = {
  services: [
    service("orders"),
    service("storefront", { front: true }),
    service("ledger", { measured: false }),
  ],
  edges: [
    {
      eventId: "OrderConfirmed",
      fromService: "orders",
      toService: "storefront",
      toScenarios: 2,
    },
  ],
  loose: [{ eventId: "OrderArchived", fromService: "orders" }],
  http: {
    links: [
      {
        fromService: "storefront",
        toService: "orders",
        routes: [route("orders", "POST /orders")],
        suspect: false,
      },
    ],
    outside: [
      {
        fromService: "orders",
        system: "mailer",
        routes: [route("mailer", "POST /mails")],
        sure: true,
      },
    ],
    ambiguous: [],
    spread: [],
    flows: [[], []],
  },
};
const smallGeometry = {
  width: 400,
  height: 300,
  nodes: [
    box("storefront", { front: true }),
    box("orders"),
    box("ledger", { measured: false }),
  ],
  arrows: [
    {
      eventId: "OrderConfirmed",
      fromService: "orders",
      toService: "storefront",
      loose: false,
      route: "M0,0",
      label: area,
    },
    {
      eventId: "OrderArchived",
      fromService: "orders",
      loose: true,
      route: "M0,0",
      label: area,
      nowhere: area,
    },
  ],
  trunks: [],
  incoming: [],
  uncalled: [],
  calls: [
    {
      fromService: "storefront",
      toService: "orders",
      kind: "link",
      routes: [route("orders", "POST /orders")],
      route: "M0,0",
      label: { ...area, text: "POST /orders" },
    },
    {
      fromService: "orders",
      system: "mailer",
      kind: "outside",
      routes: [route("mailer", "POST /mails")],
      route: "M0,0",
      label: { ...area, text: "POST /mails" },
      api: area,
    },
  ],
} as unknown as ExchangeGeometry;

const busy: ApplicationExchanges = {
  services: [
    service("orders"),
    service("shipping"),
    service("billing"),
    service("storefront", { front: true }),
  ],
  edges: [
    {
      eventId: "OrderPaid",
      fromService: "orders",
      toService: "shipping",
      toScenarios: 1,
    },
    {
      eventId: "OrderPaid",
      fromService: "orders",
      toService: "billing",
      toScenarios: 1,
    },
    {
      eventId: "ParcelSent",
      fromService: "shipping",
      toService: "storefront",
      toScenarios: 1,
    },
  ],
  loose: [
    { eventId: "OrderArchived", fromService: "orders" },
    { eventId: "OrderPurged", fromService: "orders" },
    { eventId: "BillClosed", fromService: "billing" },
  ],
  incoming: [
    {
      toService: "billing",
      producer: "bank",
      eventIds: ["PaymentSettled", "PaymentRefused"],
    },
    { toService: "shipping", producer: "bank", eventIds: ["CarrierPaid"] },
    { toService: "storefront", eventIds: ["NewsletterAsked"] },
    { toService: "billing", producer: "orders", eventIds: ["OrderVoided"] },
  ],
};
const routes = [
  "GET /a",
  "GET /b",
  "GET /c",
  "GET /d",
  "GET /e",
  "GET /f",
  "GET /g",
  "GET /shipments/{shipmentId}/labels/{labelId}",
].map((written) => route("shipping", written));
const busyGeometry = {
  width: 800,
  height: 600,
  nodes: [
    box("shipping"),
    box("orders"),
    box("storefront", { front: true }),
    box("billing"),
  ],
  arrows: [
    {
      eventId: "OrderPaid",
      fromService: "orders",
      toService: "shipping",
      loose: false,
      route: "M0,0",
    },
    {
      eventId: "OrderPaid",
      fromService: "orders",
      toService: "billing",
      loose: false,
      route: "M0,0",
    },
    {
      eventId: "ParcelSent",
      fromService: "shipping",
      toService: "storefront",
      loose: false,
      route: "M0,0",
      label: area,
    },
    {
      eventId: "OrderArchived",
      fromService: "orders",
      loose: true,
      route: "M0,0",
      label: area,
      nowhere: { ...area, x: 50 },
    },
    {
      eventId: "OrderPurged",
      fromService: "orders",
      loose: true,
      route: "M0,0",
      label: area,
      nowhere: { ...area, x: 50 },
    },
    {
      eventId: "BillClosed",
      fromService: "billing",
      loose: true,
      route: "M0,0",
      nowhere: { ...area, x: 90 },
    },
  ],
  trunks: [
    {
      fromService: "orders",
      eventId: "OrderPaid",
      receivers: ["shipping", "billing"],
      route: "M0,0",
      label: { ...area, text: "OrderPaid" },
    },
    {
      fromService: "orders",
      eventId: "OrderPaid",
      receivers: ["shipping", "billing"],
      route: "M0,0",
    },
  ],
  incoming: [
    {
      toService: "billing",
      producer: "bank",
      eventIds: ["PaymentSettled", "PaymentRefused"],
      push: false,
      route: "M0,0",
      label: { ...area, text: "PaymentSettled +1" },
      source: { ...area, x: 7 },
      fromService: false,
    },
    {
      toService: "shipping",
      producer: "bank",
      eventIds: ["CarrierPaid"],
      push: false,
      route: "M0,0",
      label: { ...area, text: "CarrierPaid" },
      source: { ...area, x: 7 },
      fromService: false,
    },
    {
      toService: "storefront",
      eventIds: ["NewsletterAsked"],
      push: true,
      route: "M0,0",
      label: { ...area, text: "🔌 NewsletterAsked" },
      source: { ...area, x: 30 },
      fromService: false,
    },
    {
      toService: "billing",
      producer: "orders",
      eventIds: ["OrderVoided"],
      push: false,
      route: "M0,0",
      label: { ...area, text: "OrderVoided" },
      source: { ...area, x: 60 },
      fromService: true,
    },
  ],
  uncalled: [
    {
      toService: "shipping",
      routes: [{ method: "GET", path: "/parcels", scenarios: [] }],
      route: "M0,0",
      label: { ...area, text: "GET /parcels" },
      source: area,
    },
  ],
  calls: [
    {
      fromService: "orders",
      toService: "shipping",
      kind: "link",
      routes,
      route: "M0,0",
      label: { ...area, text: "GET /a" },
    },
    {
      fromService: "orders",
      toService: "billing",
      kind: "suspect",
      routes: routes.slice(6),
      route: "M0,0",
      label: { ...area, text: "GET /g" },
    },
    {
      fromService: "storefront",
      kind: "ambiguous",
      candidates: ["orders", "billing", "shipping"],
      routes: [route("platform", "GET /status")],
      route: "M0,0",
      label: { ...area, text: "GET /status" },
      api: area,
    },
    {
      fromService: "billing",
      system: "",
      kind: "outside",
      routes: [route("", "POST /x")],
      route: "M0,0",
      label: { ...area, text: "POST /x" },
      api: area,
    },
  ],
} as unknown as ExchangeGeometry;

describe("the drawing of an application's map", () => {
  it("names each arrow, trunk, box and route the geometry places, and says what each one is over it", () => {
    expect(drawingTextsOf(busy, busyGeometry, "Shop")).toEqual({
      title: "The exchanges",
      arrows: [
        { label: null, outside: null },
        { label: null, outside: null },
        { label: "🔌 ParcelSent", outside: null },
        { label: "OrderArchived", outside: "outside the application?" },
        { label: "OrderPurged", outside: "outside the application?" },
        { label: null, outside: "outside the application?" },
      ],
      nowheres: ["no tested receiver", "no tested receiver"],
      trunks: [{ label: "OrderPaid" }, { label: null }],
      incoming: [
        {
          title: "Received without a tested emitter in Shop",
          label: "PaymentSettled +1",
        },
        {
          title: "Received without a tested emitter in Shop",
          label: "CarrierPaid",
        },
        {
          title: "Received without a tested emitter in Shop",
          label: "🔌 NewsletterAsked",
        },
        {
          title: "Received without a tested emitter in Shop",
          label: "OrderVoided",
        },
      ],
      sources: ["bank", "?"],
      uncalled: [
        {
          title: "No tested caller in the application",
          label: "GET /parcels",
          caller: "?",
        },
      ],
      calls: [
        {
          label: null,
          api: null,
          routes: [
            { name: "GET /a", written: "GET /a", neverCalled: false },
            { name: "GET /b", written: "GET /b", neverCalled: false },
            { name: "GET /c", written: "GET /c", neverCalled: false },
            { name: "GET /d", written: "GET /d", neverCalled: false },
            { name: "GET /e", written: "GET /e", neverCalled: false },
            { name: "GET /f", written: "GET /f", neverCalled: false },
            { name: "GET /g", written: "GET /g", neverCalled: false },
            {
              name: "GET /shipments/{shipmentId}…",
              written: "GET /shipments/{shipmentId}/labels/{labelId}",
              neverCalled: false,
            },
          ],
          more: "+2 more",
        },
        {
          label: null,
          api: null,
          routes: [
            { name: "GET /g", written: "GET /g", neverCalled: false },
            {
              name: "GET /shipments/{shipmentId}…",
              written: "GET /shipments/{shipmentId}/labels/{labelId}",
              neverCalled: false,
            },
          ],
          more: null,
        },
        { label: "GET /status", api: "? 3 services", routes: [], more: null },
        { label: "POST /x", api: "", routes: [], more: null },
      ],
      nodes: [
        {
          name: "orders",
          sub: "emits 1 · receives 1",
          said: "orders",
          front: null,
        },
        {
          name: "shipping",
          sub: "emits 1 · receives 1",
          said: "shipping",
          front: null,
        },
        {
          name: "billing",
          sub: "emits 1 · receives 1",
          said: "billing",
          front: null,
        },
        {
          name: "storefront",
          sub: "emits 1 · receives 1",
          said: "storefront",
          front: "front: where the users of its application come in",
        },
      ],
    });
  });
});

describe("the section of an application's map", () => {
  it("says the map, its buttons, its key and the Box over it, the application named", () => {
    const screen = screenOf(
      small,
      [],
      smallGeometry,
      "Shop");
    expect({
      ...screen,
      board: screen.board && {
        ...screen.board,
        zoom: { ...screen.board.zoom, leave: undefined },
        drawing: screen.board.drawing.nodes.map((node) => node.name),
      },
    }).toEqual({
      head: {
        title: "The exchanges",
        note: "What the tests of each service show of their exchanges, from their last runs.",
        clicks:
          "Click a service to see its links, an arrow to see what it carries, its reliability and the scenarios that take it.",
      },
      empty: null,
      board: {
        kinds: {
          label: "Links shown",
          choices: [
            { kind: "all", label: "All" },
            { kind: "http", label: "HTTP · 2" },
            { kind: "event", label: "Messages · 2" },
          ],
        },
        holes: {
          count: "1 hole",
          said: "1 hole in the map: what no test plays yet",
        },
        flags: null,
        legend: [
          {
            mark: "edge",
            text: "a message published in the tests of a service, received in those of another",
            kind: "event",
          },
          {
            mark: "loose",
            text: "emitted, no receiver tested in the application",
            kind: "event",
          },
          {
            mark: "call",
            text: "a route called in the tests of a service, served by another",
            kind: "http",
          },
          {
            mark: "outside",
            text: "an HTTP call no service of the application serves: an external API",
            kind: "http",
          },
          {
            mark: "unmeasured",
            text: "a service without a run: nothing to join yet",
          },
        ],
        flagLists: [],
        zoom: {
          legend: "Key",
          zoomIn: "Zoom in",
          zoomOut: "Zoom out",
          fit: "Fit",
          full: "⤢ Full screen",
        },
        close: "Close",
        stage: {
          previous: "Previous scenario",
          next: "Next scenario",
          close: "Close",
          key: "Reactions covered by each service's own tests — independent runs.",
          note: "A band of another service tells what its own scenarios test when it receives the message, not what happened in this one: each service is tested on its own, the chain joins two tests.",
          frame:
            "The Box of the chosen scenario, from the report of its service",
        },
        drawing: ["orders", "storefront", "ledger"],
      },
    });
  });

  it("says how to leave the full screen beside the other zoom buttons", () => {
    expect(screenOf(small, [], smallGeometry, "Shop").board?.zoom).toEqual({ legend: 'Key', zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Fit', full: '⤢ Full screen', leave: '✕ Leave' });
  });

  it("says only that there is nothing to draw", () => {
    expect(
      screenOf(
        { services: [service("orders")], edges: [], loose: [] },
        [],
        smallGeometry,
        "Shop"),
    ).toEqual({
      head: {
        title: "The exchanges",
        note: "What the tests of each service show of their exchanges, from their last runs.",
        clicks:
          "Click a service to see its links, an arrow to see what it carries, its reliability and the scenarios that take it.",
      },
      empty:
        "No message and no HTTP call goes between these services, as their last runs saw them.",
      board: null,
    });
  });

  it("draws the map of an application whose only arrows come from a caller no service shows or a message from outside", () => {
    const alone = { services: [service("orders")], edges: [], loose: [] };
    const calledFromNowhere: ApplicationExchanges = {
      ...alone,
      http: { links: [], outside: [], ambiguous: [], spread: [], flows: [], uncalled: [{ toService: "orders", routes: [{ method: "GET", path: "/orders", scenarios: [] }] }] },
    };
    const fedFromOutside: ApplicationExchanges = { ...alone, incoming: [{ toService: "orders", eventIds: ["PaymentCaptured"] }] };

    expect(screenOf(calledFromNowhere, [], smallGeometry, "Shop").empty).toBeNull();
    expect(screenOf(fedFromOutside, [], smallGeometry, "Shop").empty).toBeNull();
  });
});

describe("the button of the holes, a nature chosen", () => {
  it("counts the holes shown, says when a filter hides some, and hides with none", () => {
    const words = {
      count: { one: "{count} hole", other: "{count} holes" },
      countOf: { one: "{count} of {total}", other: "{count} of {total}" },
      said: { one: "{count} hole to fill", other: "{count} holes to fill" },
    };
    expect([
      holesButtonOf({ count: 1, total: 1 }, words),
      holesButtonOf({ count: 3, total: 3 }, words),
      holesButtonOf({ count: 1, total: 4 }, words),
      holesButtonOf({ count: 0, total: 4 }, words),
    ]).toEqual([
      { text: "1 hole", said: "1 hole to fill", hidden: false },
      { text: "3 holes", said: "3 holes to fill", hidden: false },
      { text: "1 of 4", said: "1 hole to fill", hidden: false },
      { text: "0 of 4", said: "0 holes to fill", hidden: true },
    ]);
  });
});
