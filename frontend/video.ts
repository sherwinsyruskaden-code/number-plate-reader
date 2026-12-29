/** Geometry and timing shared by the investigation workspace. */

/** Box [x1,y1,x2,y2] at a frame, interpolated between stored positions. */
export function boxAt(
  path: number[][],
  frame: number,
  reach: number,
): number[] | null {
  let lo = 0,
    hi = path.length - 1;
  if (hi < 0) return null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (path[mid][0] <= frame) lo = mid;
    else hi = mid - 1;
  }
  const a = path[lo];
  if (a[0] > frame) return null;
  if (a[0] === Math.floor(frame)) return a.slice(1);
  const b = path[lo + 1];
  if (!b || b[0] - a[0] > reach) return null;
  const k = (frame - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((v, i) => v + (b[i + 1] - v) * k);
}

/** Pack intervals into as few non-overlapping lanes as possible. */
export function lanes<T extends { first_ms: number; last_ms: number }>(
  items: T[],
  gap = 150,
): T[][] {
  const out: T[][] = [];
  for (const item of [...items].sort((a, b) => a.first_ms - b.first_ms)) {
    const lane = out.find((l) => l[l.length - 1].last_ms + gap < item.first_ms);
    if (lane) lane.push(item);
    else out.push([item]);
  }
  return out;
}

/** Per position, how often each character was read among same-length readings. */
export function disagreement(
  readings: { text: string; weight: number }[],
  target: string,
) {
  const same = readings.filter((r) => r.text.length === target.length);
  const total = same.reduce((n, r) => n + r.weight, 0);
  return [...target].map((chosen, i) => {
    const tally = new Map<string, number>();
    for (const r of same)
      tally.set(r.text[i], (tally.get(r.text[i]) || 0) + r.weight);
    const options = [...tally]
      .map(([char, n]) => ({ char, share: n / total }))
      .sort((a, b) => b.share - a.share);
    return { chosen, options };
  });
}
