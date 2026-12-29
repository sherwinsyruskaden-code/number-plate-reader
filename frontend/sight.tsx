/** The full picture of a sighting. Red brackets lock on to the plate and pull its crop out beside it. */
import React, { useEffect, useRef, useState } from "react";
import type { Reading } from "./types";
import { showPlate } from "./pop";
import { useLibrary } from "./ui";

type Size = [number, number];

/** The read behind a stored crop: the one whose padded box is exactly the crop's size. */
function boxOf(evidence: Reading[], [w, h]: Size, [W, H]: Size) {
  return evidence
    .filter(({ box: [a, b, c, d] }) => {
      const pad = Math.max(1, Math.trunc((d - b) * 0.07));
      return (
        Math.min(W, c + pad) - Math.max(0, a - pad) === w &&
        Math.min(H, d + pad) - Math.max(0, b - pad) === h
      );
    })
    .sort((a, b) => b.ocr - a.ocr)[0]?.box;
}

export function Sight({
  id,
  job,
  evidence,
  text,
  status,
  alt = "Full picture",
  inset,
}: {
  id: number;
  job: string;
  evidence?: Reading[];
  text?: string | null;
  status?: string;
  alt?: string;
  /** Pull the crop out of the picture, joined to the plate by a line. */
  inset?: boolean;
}) {
  const video = useLibrary().jobs.find((j) => j.id === job);
  const host = useRef<HTMLDivElement>(null);
  const [crop, setCrop] = useState<Size>();
  const [ready, setReady] = useState(false);
  // The brackets wait until the picture is on screen, so the movement is not missed.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setSeen(true),
      { threshold: 0.35 },
    );
    watch.observe(host.current!);
    return () => watch.disconnect();
  }, []);
  const W = video?.width || 1920;
  const H = video?.height || 1080;
  const box = crop && evidence && boxOf(evidence, crop, [W, H]);
  const locked = box && ready && seen;
  const [a, b, c, d] = box || [0, 0, 0, 0];
  // Small pictures get proportionally larger brackets.
  const pad = W / (inset ? 110 : 60);
  const rim = W / 300;
  const x = Math.max(rim, a - pad);
  const y = Math.max(rim, b - pad);
  const u = Math.min(W - rim, c + pad);
  const v = Math.min(H - rim, d + pad);
  const arm = Math.min(W / (inset ? 50 : 26), (v - y) * 0.45);
  // The crop opens beside the plate, on the side with room, a little towards the middle.
  const wide = crop ? Math.min(W * 0.34, (H * 0.42 * crop[0]) / crop[1]) : 0;
  const tall = crop ? (wide * crop[1]) / crop[0] : 0;
  const toRight = u + W * 0.05 + wide < W * 0.98;
  const left = toRight ? u + W * 0.05 : Math.max(W * 0.02, x - W * 0.05 - wide);
  const centre = (b + d) / 2;
  const top = Math.min(
    H * 0.97 - tall,
    Math.max(
      H * 0.03,
      centre - tall / 2 + (centre > H / 2 ? -H * 0.17 : H * 0.17),
    ),
  );
  const corner = (cx: number, cy: number, sx: number, sy: number) => (
    <path
      className="bracket"
      d={`M${cx + sx * arm} ${cy}H${cx}V${cy + sy * arm}`}
      style={
        {
          "--x": (sx > 0 ? -cx : W - cx) + "px",
          "--y": (sy > 0 ? -cy : H - cy) + "px",
        } as React.CSSProperties
      }
    />
  );
  return (
    <div
      ref={host}
      className="sight"
      style={
        { aspectRatio: `${W} / ${H}`, "--ar": W / H } as React.CSSProperties
      }
    >
      <img
        className="frame"
        alt={alt}
        src={`/api/sightings/${id}/image?frame=true`}
        onLoad={() => setReady(true)}
      />
      {locked && (
        <svg viewBox={`0 0 ${W} ${H}`} key={id} aria-hidden>
          <path
            className="shade"
            fillRule="evenodd"
            d={`M0 0H${W}V${H}H0ZM${x} ${y}V${v}H${u}V${y}Z`}
          />
          <path className="sweep across" d={`M0 ${centre}H${W}`} />
          <path className="sweep down" d={`M${(a + c) / 2} 0V${H}`} />
          {inset && (
            <path
              className="lead"
              pathLength={1}
              d={`M${toRight ? u : x} ${centre}L${toRight ? left : left + wide} ${top + tall / 2}`}
            />
          )}
          {corner(x, y, 1, 1)}
          {corner(u, y, -1, 1)}
          {corner(u, v, -1, -1)}
          {corner(x, v, 1, -1)}
        </svg>
      )}
      {locked && inset && (
        <button
          className="pull"
          disabled={!text}
          aria-label={text ? `See ${text} in 3D` : "Plate crop"}
          title={text ? "See this plate in 3D" : undefined}
          style={{
            left: (left / W) * 100 + "%",
            top: (top / H) * 100 + "%",
            width: (wide / W) * 100 + "%",
          }}
          onClick={(e) => text && showPlate({ text, status }, e.currentTarget)}
        >
          <img alt="" src={`/api/sightings/${id}/image`} />
        </button>
      )}
      {!crop && (
        <img
          className="measure"
          alt=""
          src={`/api/sightings/${id}/image`}
          onLoad={(e) =>
            setCrop([
              e.currentTarget.naturalWidth,
              e.currentTarget.naturalHeight,
            ])
          }
        />
      )}
    </div>
  );
}
