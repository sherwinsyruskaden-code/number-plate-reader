/** Press a number plate and it lifts off the page as a solid, embossed plate. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { calm } from "./scene";
import { EmbossedPlate, Icon, Plate, Tag } from "./ui";

type Shown = {
  text: string;
  status?: string;
  /** Where to read more about this plate. */
  href?: string;
  action?: string;
};
type Pressed = Shown & { from: DOMRect };

export const showPlate = (plate: Shown, from: Element) =>
  dispatchEvent(
    new CustomEvent<Pressed>("plate", {
      detail: { ...plate, from: from.getBoundingClientRect() },
    }),
  );

/** A registration that opens as a solid plate. Without any text there is nothing to press. */
export function PlateButton({
  text,
  status,
  size,
  href,
  action,
  part,
}: Omit<Shown, "text"> & {
  text: string | null;
  size?: "large";
  /** Marks the plate as the piece that travels to the next page. */
  part?: boolean;
}) {
  const plate = <Plate text={text} status={status} size={size} />;
  if (!text) return href ? <a href={href}>{plate}</a> : plate;
  return (
    <button
      type="button"
      className="plate-key"
      data-morph-part={part ? "" : undefined}
      title="See this plate in 3D"
      onClick={(e) =>
        showPlate({ text, status, href, action }, e.currentTarget)
      }
    >
      {plate}
    </button>
  );
}

export function PlatePop() {
  const [shown, show] = useState<Pressed | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  useEffect(() => {
    const open = (e: Event) => show((e as CustomEvent<Pressed>).detail);
    addEventListener("plate", open);
    return () => removeEventListener("plate", open);
  }, []);

  /** The small plate on the page, expressed as a position of the large one. */
  function origin({ from }: Pressed) {
    const to = stage.current!.getBoundingClientRect();
    const x = from.x + from.width / 2 - (to.x + to.width / 2);
    const y = from.y + from.height / 2 - (to.y + to.height / 2);
    // The metal fills 78% of its canvas.
    return `translate(${x}px,${y}px) scale(${from.width / (to.width * 0.78)})`;
  }
  useLayoutEffect(() => {
    if (!shown) return;
    leaving.current = false;
    dialog.current!.showModal();
    if (!calm())
      stage.current!.animate(
        [{ transform: origin(shown), opacity: 0.3 }, { transform: "none" }],
        { duration: 560, easing: "cubic-bezier(0.2, 1.15, 0.3, 1)" },
      );
  }, [shown]);

  function close() {
    if (!shown || leaving.current) return;
    leaving.current = true;
    const done = () => {
      dialog.current?.close();
      show(null);
    };
    if (calm()) return done();
    dialog.current!.dataset.leaving = "";
    stage.current!.animate(
      [{ transform: "none" }, { transform: origin(shown), opacity: 0 }],
      { duration: 220, easing: "cubic-bezier(0.5, 0, 0.8, 0.4)", fill: "both" },
    ).onfinish = done;
  }
  if (!shown) return null;
  return (
    <dialog
      ref={dialog}
      className="pop"
      aria-label="Number plate"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClose={() => show(null)}
      onClick={(e) => {
        if (!(e.target as Element).closest("a,button")) close();
      }}
    >
      <button className="ghost round" aria-label="Close" onClick={close}>
        <Icon name="close" />
      </button>
      <div className="pop-stage" ref={stage}>
        <EmbossedPlate text={shown.text} />
      </div>
      <div className="pop-facts">
        {shown.status && <Tag s={shown.status} />}
        {shown.status === "uncertain" && <span>Best reading, not proven</span>}
        {shown.href && shown.href !== location.hash && (
          <a
            className="button primary"
            href={shown.href}
            onClick={() => {
              dialog.current?.close();
              show(null);
            }}
          >
            {shown.action || "Open sighting"}
          </a>
        )}
      </div>
    </dialog>
  );
}
