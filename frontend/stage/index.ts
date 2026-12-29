/** The page's side of the drawings: hands two canvases to a worker and keeps it informed. */
import { calm, scene } from "../scene";
import { press } from "./press";
import type { Order, Reply } from "./worker";

let worker: Worker | null = null;
const listeners = new Set<(reply: Reply) => void>();
const order = (o: Order, moved: Transferable[] = []) =>
  worker?.postMessage(o, moved);
const supported = "OffscreenCanvas" in window && "Worker" in window;

/** Light the backdrop. The canvas stays invisible, over a painted sky, until it is drawn. */
export function lightUp(canvas: HTMLCanvasElement) {
  if (!supported) return;
  worker = new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = (e: MessageEvent<Reply>) => {
    if (e.data === "lit") {
      canvas.dataset.ready = "";
      setTimeout(preparePlate, 1500);
    }
    if (e.data === "dark") delete canvas.dataset.ready;
    listeners.forEach((tell) => tell(e.data));
  };
  const view = () => {
    // Layout offsets, because the dock may still be sliding in.
    const d = document.querySelector<HTMLElement>(".dock");
    const upright = !!d && d.offsetHeight > d.offsetWidth;
    order({
      do: "view",
      width: innerWidth,
      height: innerHeight,
      dock: d && [
        d.offsetLeft,
        upright ? (innerHeight - d.offsetHeight) / 2 : d.offsetTop,
        d.offsetWidth,
        d.offsetHeight,
      ],
    });
  };
  const offscreen = canvas.transferControlToOffscreen();
  order({ do: "scene", scene: { ...scene } });
  order({ do: "light", canvas: offscreen, still: calm() }, [offscreen]);
  view();
  addEventListener("resize", view);
  addEventListener("scene", () => order({ do: "scene", scene: { ...scene } }));
  document.addEventListener("visibilitychange", () =>
    order({ do: "hidden", hidden: document.hidden }),
  );
  if (!calm()) follow();
}

/** At most one pointer report per picture. */
function follow() {
  let waiting = 0,
    x = 0,
    y = 0;
  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "touch") return;
      x = e.clientX;
      y = e.clientY;
      waiting ||= requestAnimationFrame(() => {
        waiting = 0;
        const r = plate?.isConnected ? plate.getBoundingClientRect() : null;
        order({
          do: "point",
          x: (x / innerWidth) * 2 - 1,
          y: (y / innerHeight) * 2 - 1,
          plate:
            r && r.bottom > 0
              ? [(x - r.x) / r.width - 0.5, 0.5 - (y - r.y) / r.height]
              : null,
        });
      });
    },
    { passive: true },
  );
}

let plate: HTMLCanvasElement | null = null;
let made: Promise<boolean> | null = null;
const watch = new ResizeObserver(() => {
  if (plate)
    order({
      do: "size",
      width: plate.clientWidth,
      height: plate.clientHeight,
      density: devicePixelRatio,
    });
});

/** Build the plate ahead of time, so the first one pressed appears at once. */
export function preparePlate() {
  if (!worker) return null;
  document.fonts.load("600 100px 'Barlow Semi Condensed'");
  return (made ||= new Promise((done) => {
    plate = document.createElement("canvas");
    plate.setAttribute("aria-hidden", "true");
    const offscreen = plate.transferControlToOffscreen();
    const heard = (reply: Reply) => {
      if (reply !== "pressed" && reply !== "flat") return;
      listeners.delete(heard);
      done(reply === "pressed");
    };
    listeners.add(heard);
    order({ do: "plate", canvas: offscreen }, [offscreen]);
  }));
}

/** One plate is built once and hung wherever it is needed next. Null means it cannot be drawn. */
export async function hangPlate(host: HTMLElement, text: string) {
  const [works] = await Promise.all([
    preparePlate(),
    document.fonts.load("600 100px 'Barlow Semi Condensed'"),
  ]);
  if (!works || !plate) return null;
  const canvas = plate;
  // Textures count rows from the bottom.
  const picture = await createImageBitmap(press(text), {
    imageOrientation: "flipY",
  });
  host.append(canvas);
  watch.observe(canvas);
  order({ do: "hang", picture }, [picture]);
  return () => {
    if (canvas.parentElement !== host) return;
    watch.disconnect();
    canvas.remove();
    order({ do: "rest" });
  };
}
