import { describe, expect, it } from "vitest";
import { elapsedFraction, nextPeriod, parsePeriod, periodOf, previousPeriod } from "@/lib/period";

describe("périodes", () => {
  it("passage d'année", () => {
    expect(nextPeriod("2026-12")).toBe("2027-01");
    expect(previousPeriod("2027-01")).toBe("2026-12");
  });
  it("format", () => {
    expect(periodOf(new Date(2026, 0, 31))).toBe("2026-01");
    expect(() => parsePeriod("2026-13")).toThrow();
    expect(() => parsePeriod("26-01")).toThrow();
  });
  it("part du mois écoulée", () => {
    expect(elapsedFraction("2020-01")).toBe(1);
    expect(elapsedFraction("2999-01")).toBe(0);
  });
});
