import { describe, expect, it } from "vitest";
import { dayLabel, duration } from "./format";

describe("duration", () => {
  it("shows hours and minutes, and a dash when nothing was recorded", () => {
    expect(duration(0)).toBe("—");
    expect(duration(undefined)).toBe("—");
    expect(duration(30)).toBe("<1m");
    expect(duration(40 * 60)).toBe("40m");
    expect(duration(2 * 3600)).toBe("2h");
    expect(duration(2 * 3600 + 5 * 60)).toBe("2h 5m");
  });
});

describe("dayLabel", () => {
  const now = new Date("2026-12-03T10:00:00Z"); // 11:00 in Lagos
  it("says Today and Yesterday, otherwise the date", () => {
    expect(dayLabel("2026-12-03", now)).toBe("Today");
    expect(dayLabel("2026-12-02", now)).toBe("Yesterday");
    expect(dayLabel("2026-11-28", now)).toMatch(/28/);
  });
});
