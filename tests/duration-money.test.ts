import { describe, expect, it } from "vitest";
import { formatHMM, formatHMS, parseDuration, roundToIncrement, toDecimalHours } from "@/lib/domain/duration";
import { amountForSeconds, formatUSD, toCents } from "@/lib/domain/money";

describe("duration", () => {
  it("formats H:MM and H:MM:SS", () => {
    expect(formatHMM(57 * 3600)).toBe("57:00");
    expect(formatHMM(24 * 3600 + 30 * 60)).toBe("24:30");
    expect(formatHMS(5400)).toBe("1:30:00");
    expect(formatHMS(0)).toBe("0:00:00");
  });

  it.each([
    ["1:30", 5400],
    ["1:30:15", 5415],
    ["1.5", 5400],
    ["1.5h", 5400],
    ["90m", 5400],
    ["1h30m", 5400],
    ["1h 30", 5400],
    ["2", 7200],
    ["0:45", 2700],
  ])("parses %s", (input, expected) => {
    expect(parseDuration(input)).toBe(expected);
  });

  it.each(["", "abc", "1:75", "-1", "h"])("rejects %j", (input) => {
    expect(parseDuration(input)).toBeNull();
  });

  it("rounds to 15 minutes in each mode", () => {
    expect(roundToIncrement(7 * 60, 900)).toBe(0);
    expect(roundToIncrement(8 * 60, 900)).toBe(900);
    expect(roundToIncrement(1, 900, "up")).toBe(900);
    expect(roundToIncrement(899, 900, "down")).toBe(0);
  });

  it("gives decimal hours to 2 places", () => {
    expect(toDecimalHours(5400)).toBe(1.5);
    expect(toDecimalHours(1200)).toBe(0.33);
  });
});

describe("money", () => {
  it("converts dollars to cents without float drift", () => {
    expect(toCents("19.99")).toBe(1999);
    expect(toCents("$1,140.00")).toBe(114000);
    expect(toCents(0.1 + 0.2)).toBe(30);
  });

  it("throws on junk", () => {
    expect(() => toCents("abc")).toThrow();
  });

  it("prices time exactly", () => {
    expect(amountForSeconds(57 * 3600, 2000)).toBe(114000);
    expect(amountForSeconds(24.5 * 3600, 2000)).toBe(49000);
    expect(amountForSeconds(20 * 60, 2000)).toBe(667);
  });

  it("formats USD", () => {
    expect(formatUSD(263600)).toBe("$2,636.00");
  });
});
