/** Where each sighting runs in the light picture: a recording, the lens, then its outcome. */
import type { Hit, Status } from "./types";

export type Band = { key: string; mid: number; share: number; hits: Hit[] };
export type Line = { hit: Hit; from: number; lens: number; to: number };
/** The lens stands here, as a share of the width. */
export const LENS = 0.47;
const ORDER: Status[] = ["confirmed", "uncertain", "unreadable"];
const GAP = 0.09;

/** Stack groups from top to bottom. Every place is a share of the height. */
function stack(groups: [string, Hit[]][]) {
  const filled = groups.filter(([, hits]) => hits.length);
  const count = filled.reduce((n, [, hits]) => n + hits.length, 0);
  const step = (1 - GAP * (filled.length - 1)) / Math.max(1, count);
  const place = new Map<number, number>();
  let top = 0;
  const bands: Band[] = filled.map(([key, hits]) => {
    hits.forEach((h, i) => place.set(h.id, top + (i + 0.5) * step));
    const share = hits.length * step;
    const mid = top + share / 2;
    top += share + GAP;
    return { key, mid, share, hits };
  });
  return { bands, place };
}

export function arrange(hits: Hit[]) {
  const byTime = [...hits].sort((a, b) => a.first_ms - b.first_ms);
  const recordings = new Map<string, Hit[]>();
  for (const h of byTime)
    recordings.set(h.job_id, [...(recordings.get(h.job_id) || []), h]);
  const left = stack([...recordings]);
  const right = stack(
    ORDER.map((s) => [s, byTime.filter((h) => h.status === s)]),
  );
  // Inside the lens the lines already stand in the order they leave it.
  const inside = right.bands.flatMap((b) => b.hits);
  const lines: Line[] = inside.map((hit, i) => ({
    hit,
    from: left.place.get(hit.id)!,
    lens: (i + 0.5) / inside.length,
    to: right.place.get(hit.id)!,
  }));
  return { lines, recordings: left.bands, outcomes: right.bands };
}

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
/** Height of a line at x, both as shares. The lens is `waist` high, in the middle. */
export function heightAt(line: Line, x: number, waist: number) {
  const lens = 0.5 + (line.lens - 0.5) * waist;
  return x < LENS
    ? line.from + (lens - line.from) * ease(Math.max(0, x) / LENS)
    : lens + (line.to - lens) * ease(Math.min(1, (x - LENS) / (1 - LENS)));
}
