import { expect, test } from "vitest";
import { arrange, heightAt, LENS } from "./lines";
import type { Hit, Status } from "./types";

const hit = (id: number, job_id: string, status: Status) =>
  ({ id, job_id, status, first_ms: id * 10 }) as Hit;
const hits = [
  hit(1, "a", "unreadable"),
  hit(2, "a", "confirmed"),
  hit(3, "b", "uncertain"),
  hit(4, "b", "confirmed"),
];

test("every sighting has one line from its recording to its outcome", () => {
  const { lines, recordings, outcomes } = arrange(hits);
  expect(lines.map((l) => l.hit.id).sort()).toEqual([1, 2, 3, 4]);
  expect(recordings.map((b) => [b.key, b.hits.length])).toEqual([
    ["a", 2],
    ["b", 2],
  ]);
  expect(outcomes.map((b) => b.key)).toEqual([
    "confirmed",
    "uncertain",
    "unreadable",
  ]);
  for (const l of lines)
    for (const y of [l.from, l.lens, l.to]) {
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(1);
    }
});
test("a line starts at its recording, narrows in the lens and ends at its outcome", () => {
  const [line] = arrange(hits).lines;
  expect(heightAt(line, 0, 0.2)).toBeCloseTo(line.from);
  expect(Math.abs(heightAt(line, LENS, 0.2) - 0.5)).toBeLessThanOrEqual(0.1);
  expect(heightAt(line, 1, 0.2)).toBeCloseTo(line.to);
});
test("an empty library has no lines", () => {
  expect(arrange([]).lines).toEqual([]);
});
