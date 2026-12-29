import { describe, expect, it } from "vitest";
import { boxAt, disagreement, lanes } from "./video";

describe("investigation geometry", () => {
  const path = [
    [10, 0, 0, 10, 10],
    [20, 100, 0, 110, 10],
    [60, 0, 0, 10, 10],
  ];
  it("interpolates between stored positions only within reach", () => {
    expect(boxAt(path, 15, 12)).toEqual([50, 0, 60, 10]);
    expect(boxAt(path, 40, 12)).toBeNull();
    expect(boxAt(path, 9, 12)).toBeNull();
    expect(boxAt(path, 60, 12)).toEqual([0, 0, 10, 10]);
    expect(boxAt([], 1, 12)).toBeNull();
  });
  it("keeps overlapping tracks in separate lanes", () => {
    const t = (first_ms: number, last_ms: number) => ({ first_ms, last_ms });
    expect(lanes([t(0, 1000), t(500, 900), t(2000, 2500)]).length).toBe(2);
  });
  it("reports the characters readings disagree on", () => {
    const result = disagreement(
      [
        { text: "AB1", weight: 3 },
        { text: "AB7", weight: 1 },
        { text: "AB", weight: 9 },
      ],
      "AB1",
    );
    expect(result[2].options).toEqual([
      { char: "1", share: 0.75 },
      { char: "7", share: 0.25 },
    ]);
  });
});
