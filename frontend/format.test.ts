import { describe, it, expect } from "vitest";
import { clock, stamp, percent } from "./format";
describe("record evidence", () => {
  it("distinguishes missing scores from zero", () => {
    expect(percent(null)).toBe("—");
    expect(percent(0)).toBe("0%");
    expect(percent(0.963)).toBe("96%");
  });
  it("formats video offsets", () => {
    expect(clock(64.9)).toBe("1:04");
  });
  it("uses UTC upload times", () => {
    expect(stamp("2026-01-01T20:00:00-04:00")).toBe("2026-01-02 00:00");
  });
});
import { csvCell } from "./format";
it("quotes spreadsheet fields and neutralizes formula prefixes", () => {
  expect(csvCell("  =A1")).toBe('"\'  =A1"');
  expect(csvCell('a,"b')).toBe('"a,""b"');
  expect(csvCell(null)).toBe('""');
});
