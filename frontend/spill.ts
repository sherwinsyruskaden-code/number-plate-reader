/** The footage throws its own light onto the glass around it: a tiny copy, blurred by the CSS. */
import { useEffect, type RefObject } from "react";

export function useSpill(
  video: RefObject<HTMLVideoElement | null>,
  canvas: RefObject<HTMLCanvasElement | null>,
) {
  useEffect(() => {
    const v = video.current;
    const c = canvas.current?.getContext("2d", { alpha: false });
    if (!v || !c) return;
    const copy = () => {
      if (v.readyState >= 2 && !document.hidden) c.drawImage(v, 0, 0, 32, 18);
    };
    let timer = 0;
    const start = () => (timer ||= window.setInterval(copy, 160));
    const stop = () => {
      clearInterval(timer);
      timer = 0;
      copy();
    };
    v.addEventListener("loadeddata", copy);
    v.addEventListener("seeked", copy);
    v.addEventListener("play", start);
    v.addEventListener("pause", stop);
    copy();
    return () => {
      clearInterval(timer);
      v.removeEventListener("loadeddata", copy);
      v.removeEventListener("seeked", copy);
      v.removeEventListener("play", start);
      v.removeEventListener("pause", stop);
    };
  }, [video, canvas]);
}
