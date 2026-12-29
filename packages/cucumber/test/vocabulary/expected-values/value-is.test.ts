import { inspect } from "node:util";
import { expectedRuleHeldBy } from "@semantic-cucumber/system/internal";
import { Operation, Systems } from "@semantic-cucumber/system";
import { Drivers, forgetDrivers, useDrivers, type WiremockAdminClient } from "@semantic-cucumber/system/internal";
import { afterEach, describe, expect, it } from "vitest";
import { ValueIs } from "../../../src/vocabulary/expected-values/value-is";
import { instantNamed } from "../../../src/vocabulary/time/instant-text";

const scenarioNow = new Date("2026-03-03T10:00:00.000Z");
const reference = { scenarioNow };
const named = (text: string) => instantNamed(text, scenarioNow)!;
const metBy = (
  constraint: {
    isMetBy(actual: unknown, reference: { scenarioNow: Date }): boolean;
  },
  values: readonly unknown[],
) => values.map((value) => constraint.isMetBy(value, reference));

describe("a constraint of ValueIs", () => {
  it("present is met by any value but an absent field, undefined or null, an empty text included", () => {
    expect(
      metBy(ValueIs.present(), [
        "",
        0,
        false,
        [],
        {},
        "MUG-01",
        undefined,
        null,
      ]),
    ).toEqual([true, true, true, true, true, true, false, false]);
  });

  it("greaterThan, lessThan, atLeast and atMost compare a number, their bound included or not as named", () => {
    expect(metBy(ValueIs.greaterThan(2), [1, 2, 3])).toEqual([
      false,
      false,
      true,
    ]);
    expect(metBy(ValueIs.lessThan(2), [1, 2, 3])).toEqual([true, false, false]);
    expect(metBy(ValueIs.atLeast(2), [1, 2, 3])).toEqual([false, true, true]);
    expect(metBy(ValueIs.atMost(2), [1, 2, 3])).toEqual([true, true, false]);
  });

  it("ofLength is met by a list of exactly that many elements, never by a text of that length", () => {
    expect(
      metBy(ValueIs.ofLength(2), [["a", "b"], ["a"], ["a", "b", "c"], "ab", { length: 2 }, undefined, null]),
    ).toEqual([true, false, false, false, false, false, false]);
    expect(metBy(ValueIs.ofLength(0), [[]])).toEqual([true]);
  });

  it("ofLength refuses a length no list has", () => {
    for (const length of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => ValueIs.ofLength(length)).toThrow(`ValueIs.ofLength was given ${length}, which is the length of no list.`);
  });

  it("a numeric constraint compares a bigint as the number it is, and is not met by a text holding a number, nor by NaN", () => {
    expect(
      metBy(ValueIs.greaterThan(2), [3n, "3", Number.NaN, undefined]),
    ).toEqual([true, false, false, false]);
  });

  it("after and before are strict against a date the author wrote, read to the millisecond", () => {
    const limit = new Date("2027-01-01T00:00:00.000Z");

    expect(
      metBy(ValueIs.after(limit), [
        new Date("2027-01-01T00:00:00.001Z"),
        new Date("2027-01-01T00:00:00.000Z"),
        new Date("2026-12-31T23:59:59.999Z"),
      ]),
    ).toEqual([true, false, false]);
    expect(
      metBy(ValueIs.before(limit), [
        new Date("2026-12-31T23:59:59.999Z"),
        new Date("2027-01-01T00:00:00.000Z"),
      ]),
    ).toEqual([true, false]);
  });

  it("after and before read a Date or an ISO text carrying its zone, and never a text without zone nor a number", () => {
    const limit = new Date("2027-01-01T00:00:00.000Z");

    expect(
      metBy(ValueIs.after(limit), [
        "2027-01-01T02:00:00+01:00",
        "2027-01-02 10:00:00",
        Date.parse("2027-01-02T00:00:00Z"),
      ]),
    ).toEqual([true, false, false]);
  });

  it("after an instant of the scenario holds from that instant on, within its second of margin, as its later bound does", () => {
    const dayAgo = named("a day ago");

    expect(
      metBy(ValueIs.after(dayAgo), [
        new Date("2026-03-02T09:59:59.500Z"),
        new Date("2026-03-02T12:00:00.000Z"),
        new Date("2026-03-02T09:59:58.000Z"),
      ]),
    ).toEqual([true, true, false]);
    expect(
      metBy(ValueIs.before(dayAgo), [
        new Date("2026-03-02T10:00:00.500Z"),
        new Date("2026-03-02T10:00:02.000Z"),
      ]),
    ).toEqual([true, false]);
  });

  it("oneOf is met by one of its values, each compared strictly", () => {
    expect(
      metBy(ValueIs.oneOf("PAID", "SHIPPED"), [
        "PAID",
        "SHIPPED",
        "CANCELLED",
        undefined,
      ]),
    ).toEqual([true, true, false, false]);
    expect(metBy(ValueIs.oneOf(1, 2), [2, "2"])).toEqual([true, false]);
  });

  it("refuses, as soon as it is written, a bound or a choice no value read could ever meet", () => {
    expect(() => ValueIs.after(new Date("not a date"))).toThrow(
      "ValueIs.after was given an invalid date, which no date read can be compared to.",
    );
    expect(() => ValueIs.greaterThan(Number.NaN)).toThrow(
      "ValueIs.greaterThan was given NaN, which no value read equals or is compared to.",
    );
    expect(() => ValueIs.oneOf(1, Number.NaN)).toThrow(
      "ValueIs.oneOf was given NaN",
    );
  });

  it("is described as the author wrote it, in a message as in an inspection", () => {
    const limit = new Date("2027-01-01T00:00:00.000Z");
    const descriptions = [
      ValueIs.present(),
      ValueIs.greaterThan(3),
      ValueIs.atMost(0.5),
      ValueIs.after(limit),
      ValueIs.before(named("a day ago")),
      ValueIs.oneOf("PAID", "SHIPPED"),
    ].map(({ description }) => description);

    expect(descriptions).toEqual([
      "ValueIs.present()",
      "ValueIs.greaterThan(3)",
      "ValueIs.atMost(0.5)",
      "ValueIs.after(2027-01-01T00:00:00.000Z)",
      "ValueIs.before(a day ago (2026-03-02T10:00:00.000Z))",
      'ValueIs.oneOf("PAID", "SHIPPED")',
    ]);
    expect(inspect({ quantity: ValueIs.greaterThan(3) })).toBe(
      "{ quantity: ValueIs.greaterThan(3) }",
    );
  });

  it("bears the mark by which system refuses it in a mock, with the words of the refusal", () => {
    expect(
      expectedRuleHeldBy({ order: { quantity: ValueIs.greaterThan(3) } }),
    ).toEqual({
      written: "ValueIs.greaterThan(3)",
      nature: "a constraint of a Then",
      mockLimit: "never by a constraint of ValueIs other than oneOf",
      verifiedInThen: "it",
      carriesWrittenValues: false,
    });
    expect(
      [ValueIs.oneOf("PAID"), ValueIs.after(new Date("2027-01-01T00:00:00Z")), ValueIs.present(), ValueIs.atMost(9999)].map(
        (constraint) => expectedRuleHeldBy({ secret: constraint })?.carriesWrittenValues,
      ),
    ).toEqual([true, true, false, false]);
  });
});

describe("absent, null, noneOf and between", () => {
  it("absent, null and present part the values in three, each met by one of them only", () => {
    const values = [undefined, null, "", 0, false];

    expect(metBy(ValueIs.absent(), values)).toEqual([true, false, false, false, false]);
    expect(metBy(ValueIs.null(), values)).toEqual([false, true, false, false, false]);
    expect(metBy(ValueIs.present(), values)).toEqual([false, false, true, true, true]);
  });

  it("noneOf is met by a text, a number or a boolean none of its values, never by an absent field, null or another kind of value", () => {
    expect(metBy(ValueIs.noneOf("CANCELLED", "DELETED"), ["PAID", "CANCELLED", "DELETED", undefined, null, { status: "PAID" }, 3])).toEqual([true, false, false, false, false, false, true]);
    expect(metBy(ValueIs.noneOf(0), [1, 0, "0", Number.NaN])).toEqual([true, false, true, false]);
  });

  it("between keeps both its bounds, for numbers and bigints as for dates", () => {
    expect(metBy(ValueIs.between(1, 10), [0, 1, 5, 10, 11, 5n, "5", undefined])).toEqual([false, true, true, true, false, true, false, false]);
    const start = new Date("2027-01-01T00:00:00.000Z");
    const end = new Date("2027-01-31T00:00:00.000Z");

    expect(metBy(ValueIs.between(start, end), [new Date("2026-12-31T23:59:59.999Z"), start, "2027-01-15T12:00:00Z", end, new Date("2027-01-31T00:00:00.001Z")])).toEqual([false, true, true, true, false]);
  });

  it("between two instants of the scenario keeps the second of margin of each", () => {
    const window = ValueIs.between(named("2 days ago"), named("a day ago"));

    expect(metBy(window, [new Date("2026-03-01T09:59:58.000Z"), new Date("2026-03-01T09:59:59.500Z"), new Date("2026-03-02T00:00:00.000Z"), new Date("2026-03-02T10:00:00.500Z"), new Date("2026-03-02T10:00:02.000Z")])).toEqual([false, true, true, true, false]);
  });

  it("refuses, as it is written, what no value read could meet", () => {
    expect(() => ValueIs.between(10, 1)).toThrow("ValueIs.between was given 10 above 1, which no value read lies between.");
    expect(() => ValueIs.between(Number.NaN, 1)).toThrow("ValueIs.between was given NaN, which no value read equals or is compared to.");
    expect(() => ValueIs.between(new Date("x"), new Date())).toThrow("ValueIs.between was given an invalid date, which no date read can be compared to.");
    expect(() => ValueIs.between(new Date("2027-02-01T00:00:00Z"), new Date("2027-01-01T00:00:00Z"))).toThrow("ValueIs.between was given 2027-02-01T00:00:00.000Z above 2027-01-01T00:00:00.000Z, which no value read lies between.");
    expect(() => ValueIs.noneOf(Number.NaN)).toThrow("ValueIs.noneOf was given NaN, which no value read equals or is compared to.");
    expect(() => ValueIs.between("a" as never, "b" as never)).toThrow("ValueIs.between takes two numbers or two dates, which no other value read lies between.");
  });

  it("is described as the author wrote it, and masked under a sensitive name when it carries values the author wrote", () => {
    const start = new Date("2026-01-01T00:00:00.000Z");
    const written = [ValueIs.absent(), ValueIs.null(), ValueIs.noneOf("CANCELLED", "DELETED"), ValueIs.between(1, 10), ValueIs.between(start, named("now"))];

    expect(written.map(({ description }) => description)).toEqual([
      "ValueIs.absent()",
      "ValueIs.null()",
      'ValueIs.noneOf("CANCELLED", "DELETED")',
      "ValueIs.between(1, 10)",
      "ValueIs.between(2026-01-01T00:00:00.000Z, now)",
    ]);
    expect(written.map((constraint) => expectedRuleHeldBy({ secret: constraint })?.carriesWrittenValues)).toEqual([false, false, true, false, true]);
  });
});

describe('a constraint of ValueIs in the body filter of a mock', () => {
  afterEach(() => forgetDrivers());

  it('is refused as the mock is placed, the refusal naming the constraint as the author wrote it', () => {
    const inventory = inventoryOn(Drivers.wiremockOver(silentClient()));

    expect(() => inventory.reserveStock.whenBody.matches({ quantity: ValueIs.greaterThan(3) })).toThrow(
      'The mock of inventory:reserveStock filters its body on ValueIs.greaterThan(3), a constraint of a Then. A mock compares a body as it is written, never by a constraint of ValueIs other than oneOf. Filter on another field, and verify it in a Then.',
    );
  });
});

describe('ValueIs.oneOf in the body filter of a mock', () => {
  afterEach(() => forgetDrivers());

  it('places a mock that matches a body carrying one of its values', async () => {
    const posted: unknown[] = [];
    const inventory = inventoryOn(Drivers.wiremockOver({ ...silentClient(), postJson: async (_path: string, body: unknown) => (posted.push(body), {}) } as unknown as WiremockAdminClient));

    await inventory.reserveStock.whenBody.matches({ status: ValueIs.oneOf('PAID', 'SHIPPED') }).succeedsWith(200, { reserved: true });

    expect(JSON.stringify(posted)).toContain('(@[\\"status\\"] == \\"PAID\\" || @[\\"status\\"] == \\"SHIPPED\\")');
  });
});

function silentClient(): WiremockAdminClient {
  return { getJson: async () => ({}), postJson: async () => ({}), putJson: async () => ({}), deleteJson: async () => ({}), putText: async () => undefined } as unknown as WiremockAdminClient;
}

function inventoryOn(driver: ReturnType<typeof Drivers.wiremockOver>) {
  useDrivers({ http: driver });
  return Systems.ExternalApi.create({ name: 'inventory', operations: { reserveStock: Operation.command({ description: 'Reserve stock', match: { method: 'POST', path: '/reservations' } }) } });
}
