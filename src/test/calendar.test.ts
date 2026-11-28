import { describe, expect, it } from "vitest";
import { daysInYear, eraFor, formatSpan, formatYear, validateEra } from "@/lib/ek/calendar";

const eras = [
  { id: "a", name: "Age of Embers", start_year: 0, end_year: 400, color: "#000" },
  { id: "b", name: "Long Winter", start_year: 380, end_year: 420, color: "#000" },
  { id: "c", name: "Present Age", start_year: 421, end_year: null, color: "#000" },
];

describe("calendar", () => {
  it("sums month lengths", () => expect(daysInYear({ months: [{ name: "a", days: 30 }, { name: "b", days: 31 }] })).toBe(61));
  it("formats years with suffix", () => {
    expect(formatYear(412, { year_suffix: "AR" })).toBe("412 AR");
    expect(formatYear(-12, { year_suffix: "AR" })).toBe("12 before AR");
    expect(formatYear(5, null)).toBe("5");
    expect(formatSpan(10, 10, { year_suffix: "AR" })).toBe("10 AR");
  });
  it("finds the latest-starting era on overlap", () => expect(eraFor(390, eras)?.id).toBe("b"));
  it("open-ended eras contain future years", () => expect(eraFor(9999, eras)?.id).toBe("c"));
  it("years before every era have none", () => expect(eraFor(-5, eras)).toBeNull());
  it("rejects eras ending before they start", () => expect(validateEra("X", 10, 5)).not.toBeNull());
  it("accepts open-ended eras", () => expect(validateEra("X", 10, null)).toBeNull());
});
