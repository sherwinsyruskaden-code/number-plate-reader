/** Everything that touches the graphics card happens here, away from the page. */
import type { Scene } from "../scene";
import { room } from "./gl";
import { startLight } from "./light";
import { startPlate } from "./plate";

export type Order =
  | { do: "light"; canvas: OffscreenCanvas; still: boolean }
  | { do: "plate"; canvas: OffscreenCanvas }
  | { do: "view"; width: number; height: number; dock: number[] | null }
  | { do: "scene"; scene: Scene }
  | { do: "hidden"; hidden: boolean }
  | { do: "point"; x: number; y: number; plate: [number, number] | null }
  | { do: "size"; width: number; height: number; density: number }
  | { do: "hang"; picture: ImageBitmap }
  | { do: "rest" };
export type Reply = "lit" | "dark" | "pressed" | "flat";

const say = (reply: Reply) => (self as unknown as Worker).postMessage(reply);
let light: Awaited<ReturnType<typeof startLight>> = null;
let plate: Awaited<ReturnType<typeof startPlate>> = null;

/** Orders wait for the one before, so a drawing exists before it is asked to move. */
let turn: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<Order>) => {
  const order = e.data;
  turn = turn.then(() => carry(order));
};

async function carry(order: Order) {
  switch (order.do) {
    case "light":
      room.still = order.still;
      light = await startLight(order.canvas, () => say("dark"));
      return say(light ? "lit" : "dark");
    case "plate":
      plate = await startPlate(order.canvas);
      return say(plate ? "pressed" : "flat");
    case "view":
      return light?.view(order.width, order.height, order.dock);
    case "scene":
      room.scene = order.scene;
      light?.wake();
      return plate?.wake();
    case "hidden":
      room.hidden = order.hidden;
      light?.wake();
      return plate?.wake();
    case "point":
      light?.move(order.x, order.y);
      if (order.plate) plate?.move(...order.plate);
      return;
    case "size":
      return plate?.size(order.width, order.height, order.density);
    case "hang":
      return plate?.hang(order.picture);
    case "rest":
      return plate?.rest();
  }
}
