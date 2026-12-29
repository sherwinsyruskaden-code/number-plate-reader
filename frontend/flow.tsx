/**
 * The opening picture. Each line is a sighting and each spark on it is one stored reading. Sparks
 * leave their recording as plain light; only readings that agree come out of the lens, in the
 * colour of the outcome.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { arrange, heightAt, LENS, type Line } from "./lines";
import { clock } from "./format";
import { calm } from "./scene";
import type { Hit, Job, Status } from "./types";
import { Plate, Tag, title } from "./ui";

const PLAIN = "255,240,218";
const TONE: Record<Status, string> = {
  confirmed: "95,227,171",
  uncertain: "255,169,56",
  unreadable: "128,150,154",
};
const HREF: Record<string, string> = {
  confirmed: "#vehicles",
  uncertain: "#review",
  unreadable: "#review",
};
const WAIST = 0.2;
const EDGE = 26;
/** A steady number between 0 and 1 for a sighting's nth spark. */
const chance = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const canvasOf = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** A spark with its tail, drawn once per colour. */
function comet(tone: string) {
  const c = canvasOf(96, 18);
  const g = c.getContext("2d")!;
  const tail = g.createLinearGradient(0, 0, 86, 0);
  tail.addColorStop(0, `rgba(${tone},0)`);
  tail.addColorStop(1, `rgba(${tone},.85)`);
  g.fillStyle = tail;
  g.beginPath();
  g.moveTo(0, 9);
  g.lineTo(86, 7.4);
  g.lineTo(86, 10.6);
  g.fill();
  const head = g.createRadialGradient(86, 9, 0, 86, 9, 9);
  head.addColorStop(0, "rgba(255,255,255,1)");
  head.addColorStop(0.25, `rgba(${tone},.95)`);
  head.addColorStop(1, `rgba(${tone},0)`);
  g.fillStyle = head;
  g.fillRect(76, 0, 20, 18);
  return c;
}

type Spark = { line: Line; start: number; pace: number; passes: boolean };
/** The lines draw themselves once per visit. */
let opened = false;

function paint(canvas: HTMLCanvasElement, lines: Line[]) {
  const g = canvas.getContext("2d")!;
  const still = calm();
  const comets = {
    plain: comet(PLAIN),
    confirmed: comet(TONE.confirmed),
    uncertain: comet(TONE.uncertain),
    unreadable: comet(TONE.unreadable),
  };
  const sparks: Spark[] = lines.flatMap((line) =>
    Array.from({ length: line.hit.reads }, (_, i) => ({
      line,
      start: chance(line.hit.id, i),
      pace: 1 / (9 + 4 * chance(line.hit.id, 99)),
      passes: i < line.hit.agree,
    })),
  );
  let W = 0,
    H = 0,
    ratio = 1,
    // Narrow pictures get finer lines and smaller sparks, or the light would run together.
    fine = 1,
    back = canvasOf(1, 1),
    request = 0,
    shown = true,
    born = 0,
    quiet = 0,
    picked: Line | null = null,
    last: Line | null = null;
  const y = (line: Line, x: number) =>
    EDGE + heightAt(line, x / W, WAIST) * (H - 2 * EDGE);

  function trace(c: CanvasRenderingContext2D, line: Line, a = 0, b = W) {
    c.beginPath();
    for (let x = a; x < b; x += 7) c.lineTo(x, y(line, x));
    c.lineTo(b, y(line, b));
  }
  function inkOf(c: CanvasRenderingContext2D, line: Line, strength: number) {
    const tone = TONE[line.hit.status];
    const lost = line.hit.status === "unreadable";
    const ink = c.createLinearGradient(0, 0, W, 0);
    ink.addColorStop(0, `rgba(${PLAIN},${0.12 * strength})`);
    ink.addColorStop(LENS - 0.04, `rgba(${PLAIN},${0.36 * strength})`);
    // Lines lie on top of each other near the lens, so they start faint there.
    ink.addColorStop(LENS + 0.02, `rgba(${tone},${0.2 * strength})`);
    ink.addColorStop(LENS + 0.24, `rgba(${tone},${0.55 * strength})`);
    ink.addColorStop(1, `rgba(${tone},${(lost ? 0.12 : 0.55) * strength})`);
    return ink;
  }
  /** Everything that holds still: beams, lines and the glow around the lens. */
  function prepare() {
    back = canvasOf(W * ratio, H * ratio);
    const c = back.getContext("2d")!;
    c.scale(ratio, ratio);
    c.globalCompositeOperation = "lighter";
    c.lineJoin = "round";
    for (const status of Object.keys(TONE) as Status[]) {
      const group = lines.filter((l) => l.hit.status === status);
      if (!group.length) continue;
      const beam = c.createLinearGradient(LENS * W, 0, W, 0);
      beam.addColorStop(0, `rgba(${TONE[status]},.3)`);
      beam.addColorStop(1, `rgba(${TONE[status]},.03)`);
      c.fillStyle = beam;
      trace(c, group[0], LENS * W, W);
      for (let x = W; x > LENS * W; x -= 7) c.lineTo(x, y(group.at(-1)!, x));
      c.fill();
    }
    for (const line of lines) {
      const weight = 0.7 + 1.5 * (line.hit.confidence ?? 0.2);
      for (const [width, strength] of [
        [9, 0.09],
        [3.5, 0.22],
        [1, 0.95],
      ]) {
        c.strokeStyle = inkOf(c, line, strength * fine ** 0.4);
        c.lineWidth = width * weight * fine;
        trace(c, line);
        c.stroke();
      }
    }
    const x = LENS * W,
      h = H / 2;
    const glow = c.createRadialGradient(x, h, 0, x, h, H * 0.46);
    glow.addColorStop(0, `rgba(${PLAIN},.34)`);
    glow.addColorStop(0.3, "rgba(255,170,90,.12)");
    glow.addColorStop(1, "rgba(255,170,90,0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, W, H);
  }
  function lens() {
    const w = 30 * fine ** 0.5,
      h = (H - 2 * EDGE) * WAIST + 64,
      x = LENS * W - w / 2,
      top = H / 2 - h / 2;
    const glass = g.createLinearGradient(x, 0, x + w, 0);
    glass.addColorStop(0, "rgba(255,255,255,.5)");
    glass.addColorStop(0.18, "rgba(255,255,255,.08)");
    glass.addColorStop(0.72, "rgba(255,255,255,.05)");
    glass.addColorStop(1, "rgba(255,226,186,.62)");
    g.fillStyle = glass;
    g.strokeStyle = "rgba(255,244,228,.75)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.roundRect(x, top, w, h, w / 2);
    g.fill();
    g.stroke();
    g.fillStyle = "rgba(255,255,255,.8)";
    g.beginPath();
    g.roundRect(x + 5, top + 12, 2.5, h * 0.36, 2);
    g.fill();
  }
  function spark(s: Spark, seconds: number, limit: number) {
    const at = still ? s.start : (s.start + (seconds + 40) * s.pace) % 1;
    const x = at * W;
    if (x > limit) return;
    const past = at - LENS;
    let alpha = Math.min(1, at * 14, (1 - at) * 14) * fine ** 0.6;
    if (!s.passes && past > -0.012) {
      // A reading that nothing agreed with goes out inside the lens.
      alpha *= 1 - (past + 0.012) / 0.03;
      if (alpha <= 0) return;
    }
    const top = y(s.line, x);
    const slope = (y(s.line, x + 2) - top) / 2;
    const size = ratio * 0.62 * fine ** 0.7;
    const long = Math.hypot(1, slope);
    g.setTransform(
      size / long,
      (size * slope) / long,
      (-size * slope) / long,
      size / long,
      x * ratio,
      top * ratio,
    );
    const chosen = !picked || s.line === picked;
    g.globalAlpha = alpha * (chosen ? 1 : 1 - 0.85 * quiet);
    g.drawImage(comets[past > 0 ? s.line.hit.status : "plain"], -86, -9);
  }
  function draw(time: number) {
    request = 0;
    born ||= time;
    const seconds = time / 1000;
    const progress = still || opened ? 1 : Math.min(1, (time - born) / 1700);
    if (progress === 1) opened = true;
    const limit = W * (1 - (1 - progress) ** 3);
    quiet += ((picked ? 1 : 0) - quiet) * (still ? 1 : 0.18);
    if (picked) last = picked;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const cut = Math.round(limit * ratio);
    if (cut > 0) {
      g.globalAlpha = 1 - 0.72 * quiet;
      g.drawImage(back, 0, 0, cut, back.height, 0, 0, cut, back.height);
    }
    g.globalCompositeOperation = "lighter";
    if (last && quiet > 0.02) {
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.globalAlpha = quiet;
      for (const [width, strength] of [
        [14, 0.3],
        [5, 0.6],
        [2.4, 2],
      ]) {
        g.strokeStyle = inkOf(g, last, strength);
        g.lineWidth = width;
        trace(g, last);
        g.stroke();
      }
    }
    for (const s of sparks) spark(s, seconds, limit);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = Math.min(1, progress * 3);
    lens();
    if (!still) wake();
  }
  function wake() {
    if (!request && shown && W) request = requestAnimationFrame(draw);
  }
  function measure() {
    if (!canvas.clientWidth) return;
    if (W === canvas.clientWidth && H === canvas.clientHeight) return;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    ratio = Math.min(devicePixelRatio, 1.75);
    fine = Math.min(1, Math.max(0.3, W / 800));
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    prepare();
    wake();
  }
  // Measured at once, so the lines answer the pointer from the first moment.
  measure();
  const size = new ResizeObserver(measure);
  size.observe(canvas);
  const seen = new IntersectionObserver(([e]) => {
    shown = e.isIntersecting;
    wake();
  });
  seen.observe(canvas);
  return {
    /** The line nearest to a point, if one is close enough to mean it. */
    near(px: number, py: number) {
      let best: Line | null = null,
        least = 16;
      for (const line of lines) {
        const d = Math.abs(y(line, px) - py);
        if (d < least) {
          least = d;
          best = line;
        }
      }
      return best && { line: best, y: y(best, px), wide: W, high: H };
    },
    pick(line: Line | null) {
      picked = line;
      wake();
    },
    stop() {
      cancelAnimationFrame(request);
      size.disconnect();
      seen.disconnect();
    },
  };
}

export function Flow({ hits, jobs }: { hits: Hit[]; jobs: Job[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const picture = useRef<ReturnType<typeof paint> | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const pointer = useRef<{ clientX: number; clientY: number } | null>(null);
  const [over, setOver] = useState<Hit | null>(null);
  const { lines, recordings, outcomes } = useMemo(() => arrange(hits), [hits]);
  useEffect(() => {
    picture.current = paint(canvas.current!, lines);
    // Fresh data redraws the picture under a pointer that may be resting on it.
    if (pointer.current) find(pointer.current);
    return () => picture.current?.stop();
  }, [lines]);

  function leave() {
    pointer.current = null;
    picture.current?.pick(null);
    setOver(null);
  }
  function find(e: { clientX: number; clientY: number }) {
    pointer.current = { clientX: e.clientX, clientY: e.clientY };
    const r = canvas.current!.getBoundingClientRect();
    const x = e.clientX - r.x;
    const hit = picture.current?.near(x, e.clientY - r.y);
    picture.current?.pick(hit?.line || null);
    if (hit && card.current) {
      const right = x + 262 > hit.wide;
      const top = Math.min(Math.max(hit.y - 84, 0), hit.high - 190);
      card.current.style.transform = `translate(${right ? x - 256 : x + 22}px,${top}px)`;
    }
    setOver(hit?.line.hit || null);
    return hit?.line.hit;
  }
  const place = (mid: number) => ({
    top: `calc(${EDGE}px + (100% - ${2 * EDGE}px) * ${mid})`,
  });
  return (
    <div className="flow">
      <ul className="flow-from" aria-label="Recordings">
        {recordings
          .filter((b) => b.share > 0.07)
          .map((b) => {
            const job = jobs.find((j) => j.id === b.key);
            return (
              <li key={b.key} style={place(b.mid)}>
                <a href={"#investigate/" + b.key}>
                  <b>{b.hits[0].name}</b>
                  <small>
                    {b.hits.length} sightings
                    {job && ", " + clock(job.seconds)}
                  </small>
                </a>
              </li>
            );
          })}
      </ul>
      <div className="flow-light">
        <canvas
          ref={canvas}
          role="img"
          aria-label={`${lines.length} sightings running from their recordings to ${outcomes
            .map((b) => `${b.hits.length} ${b.key}`)
            .join(", ")}`}
          data-over={over ? "" : undefined}
          onPointerMove={(e) => {
            if (e.pointerType !== "touch") find(e);
          }}
          onPointerDown={(e) => (touched.current = e.pointerType === "touch")}
          onPointerLeave={(e) => e.pointerType !== "touch" && leave()}
          onClick={(e) => {
            const before = over;
            const hit = find(e);
            // The first tap shows the plate, the second opens it.
            if (hit && (!touched.current || before?.id === hit.id))
              location.hash = "detail/" + hit.id;
          }}
        />
        <div className="flow-card" ref={card} data-on={over ? "" : undefined}>
          {over && (
            <div data-morph={"hit-" + over.id}>
              <img alt="" src={`/api/sightings/${over.id}/image`} />
              <Plate text={over.plate} status={over.status} />
              <Tag s={over.status} />
              <small>
                {over.agree} of {over.reads} readings agree
              </small>
            </div>
          )}
        </div>
      </div>
      <ul className="flow-to" aria-label="Outcomes">
        {outcomes.map((b) => (
          <li key={b.key} className={b.key} style={place(b.mid)}>
            <a href={HREF[b.key]}>
              <i />
              {title(b.key)}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
