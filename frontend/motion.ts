/** Movement between places: depth on route changes, shared pictures, and light on glass edges. */
import { flushSync } from "react-dom";
import { calm } from "./scene";

const ORDER = [
  "overview",
  "videos",
  "investigate",
  "sightings",
  "vehicles",
  "review",
];
const DEEP: Record<string, string> = {
  detail: "sightings",
  vehicle: "vehicles",
  video: "investigate",
};
const parse = (hash: string) => {
  const [page = "", argument = ""] = (hash.slice(1) || "overview").split("/");
  return { page, id: argument.split("@")[0] };
};
/** The thing a route is about, named the same way in lists and on its own page. */
function subjectOf(hash: string) {
  const { page, id } = parse(hash);
  if (!id) return "";
  if (page === "detail" || page === "review") return "hit-" + id;
  if (page === "video" || page === "investigate") return "job-" + id;
  if (page === "vehicle") return "vehicle-" + id;
  return "";
}
function direction(from: string, to: string) {
  const a = parse(from).page,
    b = parse(to).page;
  const level = (p: string) => (p === "overview" ? 0 : p in DEEP ? 2 : 1);
  if (level(a) !== level(b)) return level(b) > level(a) ? "in" : "out";
  const place = (p: string) => ORDER.indexOf(DEEP[p] || p);
  return place(b) < place(a) ? "back" : "on";
}

let pressed: Element | null = null;
let light: { finished: Promise<void> } | null = null;

const inView = (e: Element) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
};
/** The picture or plate that stands for a subject in a list. */
function stand(key: string) {
  if (!key) return null;
  const hosts = [...document.querySelectorAll(`[data-morph="${key}"]`)];
  const host = hosts.find((h) => h.contains(pressed)) || hosts.find(inView);
  const part =
    host?.querySelector("[data-morph-part]") || host?.querySelector("img");
  return part && inView(part) ? (part as HTMLElement) : null;
}
const arrival = () => {
  const e = document.querySelector<HTMLElement>("[data-subject]");
  return e && inView(e) ? e : null;
};

/** Run a DOM update as a view transition, sharing one element between both states. */
function transition(
  kind: string,
  before: () => HTMLElement | null,
  update: () => void,
  after: () => HTMLElement | null,
) {
  if (!document.startViewTransition || calm() || document.hidden)
    return update();
  const root = document.documentElement;
  const named: HTMLElement[] = [];
  const name = (e: HTMLElement | null) => {
    if (!e) return;
    e.style.viewTransitionName = "subject";
    named.push(e);
  };
  // Only the old page is captured. The new one stays live underneath, so it takes clicks at once.
  const old: [string, string][] = [
    [".view", kind === "peek" ? "" : "view"],
    [".dock", innerWidth <= 760 ? "dock" : ""],
  ];
  const mark = (on: boolean) => {
    for (const [selector, value] of old) {
      const e = document.querySelector<HTMLElement>(selector);
      if (e) e.style.viewTransitionName = on ? value : "";
    }
  };
  mark(true);
  root.dataset.depth = kind;
  root.style.setProperty("--from-y", -scrollY + "px");
  const start = before();
  name(start);
  const run = document.startViewTransition(() => {
    mark(false);
    flushSync(update);
    if (start) start.style.viewTransitionName = "";
    if (start) name(after());
  });
  light = run;
  run.ready.catch(() => {});
  run.updateCallbackDone.catch(() => {});
  run.finished
    .catch(() => {})
    .finally(() => {
      for (const e of named)
        if (light === run || !e.isConnected) e.style.viewTransitionName = "";
      if (light === run) delete root.dataset.depth;
    });
}

export function travel(from: string, to: string, update: () => void) {
  document.documentElement.classList.remove("arriving");
  const kind = direction(from, to);
  const goal = subjectOf(to),
    source = subjectOf(from);
  transition(
    kind,
    () => stand(goal) || arrival(),
    update,
    () => arrival() || stand(source),
  );
}

/** Open a preview from the row that was pressed. */
export function lift(key: string, update: () => void) {
  transition(
    "peek",
    () => stand(key),
    update,
    () => document.querySelector<HTMLElement>("dialog[open] [data-subject]"),
  );
}

/**
 * One listener lights the edges of the glass near the pointer and tilts the cards marked with
 * data-tilt. Values are written straight to the elements, so React never re-renders for it.
 */
export function followPointer() {
  addEventListener("pointerdown", (e) => (pressed = e.target as Element), {
    capture: true,
    passive: true,
  });
  if (calm()) return;
  let request = 0,
    x = 0,
    y = 0,
    tilted: HTMLElement | null = null;
  const settle = () => {
    tilted?.style.removeProperty("--rx");
    tilted?.style.removeProperty("--ry");
    tilted = null;
  };
  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "touch") return;
      x = e.clientX;
      y = e.clientY;
      request ||= requestAnimationFrame(() => {
        request = 0;
        const target = document.elementFromPoint(x, y);
        // Read every box first, then write, so the page is laid out once.
        const glass = [...document.querySelectorAll<HTMLElement>(".glass")];
        const boxes = glass.map((g) => g.getBoundingClientRect());
        const card = target?.closest<HTMLElement>("[data-tilt]") || null;
        const box = card?.getBoundingClientRect();
        glass.forEach((g, i) => {
          const b = boxes[i];
          if (b.bottom < -200 || b.top > innerHeight + 200) return;
          g.style.setProperty("--mx", Math.round(x - b.x) + "px");
          g.style.setProperty("--my", Math.round(y - b.y) + "px");
        });
        if (card !== tilted) settle();
        if (card && box) {
          tilted = card;
          const most = Number(card.dataset.tilt) || 7;
          const px = (x - box.x) / box.width - 0.5,
            py = (y - box.y) / box.height - 0.5;
          card.style.setProperty("--ry", (px * most).toFixed(2) + "deg");
          card.style.setProperty("--rx", (-py * most).toFixed(2) + "deg");
        }
      });
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", settle);
}
