import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("keeps figures plain and quotes cells holding commas, quotes or line breaks", () => {
    const csv = toCsv([{ name: 'Gas "One", Ltd', money: "1500.50", note: null }], [
      { header: "Company", value: (r) => r.name },
      { header: "Money", value: (r) => r.money },
      { header: "Note", value: (r) => r.note },
    ]);
    expect(csv).toBe('Company,Money,Note\n"Gas ""One"", Ltd",1500.50,');
  });
});
