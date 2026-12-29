/** Video investigation: original footage, live overlay, timeline and track inspector. */
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { clock } from "../format";
import { PlateButton } from "../pop";
import { Sight } from "../sight";
import type { Job, Status, Track } from "../types";
import {
  Empty,
  Icon,
  Loading,
  Meter,
  Panel,
  Plate,
  Problem,
  STATUS,
  Tag,
  title,
  useData,
  useLibrary,
} from "../ui";
import { boxAt, lanes } from "../video";
import { setScene } from "../scene";
import { useSpill } from "../spill";

type Data = { video: Job; tracks: Track[] };

export default function Investigate({ id, at }: { id?: string; at?: number }) {
  const { jobs, version } = useLibrary();
  const done = jobs.filter((j) => j.status === "done");
  const job = done.find((j) => j.id === id) || (id ? undefined : done[0]);
  const { data, error } = useData<Data>(
    job ? `jobs/${job.id}/tracks` : "",
    version,
    "tracks" + job?.id,
  );
  if (!job)
    return (
      <Empty>
        {id
          ? "This recording is not ready to investigate."
          : "Process a recording to investigate it."}{" "}
        <a href="#videos">Open the video library</a>
      </Empty>
    );
  return (
    <>
      <Problem>{error}</Problem>
      {data ? (
        <Workspace key={job.id} data={data} jobs={done} start={at} />
      ) : (
        !error && <Waiting job={job} />
      )}
    </>
  );
}

/** The picture is known before the tracks are, so the stage opens at once. */
function Waiting({ job }: { job: Job }) {
  return (
    <div className="investigate">
      <div className="stage-column">
        <div className="player">
          <div
            className="stage"
            data-subject
            style={{ aspectRatio: `${job.width} / ${job.height}` }}
          >
            <img alt="" src={`/api/jobs/${job.id}/thumbnail`} />
          </div>
          <div className="transport" />
        </div>
      </div>
      <Panel className="timeline-panel" title="Timeline">
        <Loading rows={4} />
      </Panel>
      <aside className="inspector">
        <Panel title="Track">
          <Loading rows={5} />
        </Panel>
      </aside>
    </div>
  );
}

function Workspace({
  data: { video: job, tracks },
  jobs,
  start,
}: {
  data: Data;
  jobs: Job[];
  start?: number;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(start || 0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [overlay, setOverlay] = useState(true);
  const [filter, setFilter] = useState<Status | "">("");
  const [zoom, setZoom] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  useSpill(video, glow);
  // The light field rests while footage plays, so the video has the graphics card to itself.
  useEffect(() => {
    setScene({ hold: playing });
    return () => setScene({ hold: false });
  }, [playing]);
  const first = start
    ? tracks.find((t) => t.last_ms >= start * 1000)
    : tracks[0];
  const [chosen, choose] = useState<number | undefined>(first?.id);
  const track = tracks.find((t) => t.id === chosen);
  const shown = tracks.filter((t) => !filter || t.status === filter);
  const rows = useMemo(() => lanes(shown), [shown.map((t) => t.id).join()]);
  const frame = time * job.fps;
  const reach = Math.max(2, Math.round(0.45 * job.fps));
  const visible = shown.flatMap((t) => {
    const box = boxAt(t.path, frame, reach);
    return box ? [{ t, box }] : [];
  });
  const events = useMemo(
    () =>
      [...new Set(shown.map((t) => t.first_ms / 1000))].sort((a, b) => a - b),
    [shown.map((t) => t.id).join()],
  );

  // Follow the decoded frame exactly while the video plays.
  useEffect(() => {
    const v = video.current;
    if (!v || !("requestVideoFrameCallback" in v)) return;
    let handle = 0;
    const tick = (_: number, m: { mediaTime: number }) => {
      setTime(m.mediaTime);
      handle = v.requestVideoFrameCallback(tick);
    };
    handle = v.requestVideoFrameCallback(tick);
    return () => v.cancelVideoFrameCallback(handle);
  }, []);
  useEffect(() => {
    if (video.current) video.current.playbackRate = rate;
  }, [rate]);

  function seek(seconds: number) {
    const t = Math.max(0, Math.min(job.seconds - 1 / job.fps, seconds));
    setTime(t);
    if (video.current) video.current.currentTime = t + 0.001;
  }
  function toggle() {
    const v = video.current;
    if (v) v.paused ? v.play() : v.pause();
  }
  function step(frames: number) {
    video.current?.pause();
    seek((Math.floor(frame + 0.001) + frames) / job.fps);
  }
  function jump(direction: 1 | -1) {
    const next =
      direction > 0
        ? events.find((e) => e > time + 0.05)
        : [...events].reverse().find((e) => e < time - 0.05);
    if (next !== undefined) seek(next);
  }
  function pick(t: Track) {
    choose(t.id);
    seek(t.first_ms / 1000);
  }
  // Keep the playhead in view when the timeline is zoomed in.
  useEffect(() => {
    const box = scroller.current;
    if (!box || zoom === 1) return;
    const x = (time / job.seconds) * box.scrollWidth;
    if (x < box.scrollLeft + 20 || x > box.scrollLeft + box.clientWidth - 20)
      box.scrollLeft = x - box.clientWidth / 3;
  }, [time, zoom]);
  const tick =
    [0.5, 1, 2, 5, 10, 15, 30, 60].find(
      (step) => job.seconds / step <= 12 * zoom,
    ) || 60;
  const ticks = Array.from(
    { length: Math.floor((job.seconds - tick * 0.4) / tick) + 1 },
    (_, i) => i * tick,
  );

  const percentOf = (ms: number) => (100 * ms) / (job.seconds * 1000) + "%";

  return (
    <div className="investigate">
      <div className="stage-column">
        <div className="toolbar">
          <select
            aria-label="Recording"
            value={job.id}
            onChange={(e) => (location.hash = "investigate/" + e.target.value)}
          >
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </select>
          <span className="meta">
            {job.width} × {job.height}, {job.fps.toFixed(1)} fps,{" "}
            {tracks.length} tracks
          </span>
        </div>
        <canvas
          className="spill"
          ref={glow}
          width={32}
          height={18}
          aria-hidden
        />
        <div className="player" aria-label="Video player">
          <div
            className="stage"
            data-subject
            style={{ aspectRatio: `${job.width} / ${job.height}` }}
          >
            <video
              ref={video}
              muted
              playsInline
              preload="auto"
              poster={`/api/jobs/${job.id}/thumbnail`}
              src={`/api/jobs/${job.id}/original`}
              onClick={toggle}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onSeeked={(e) => setTime(e.currentTarget.currentTime)}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = time + 0.001;
                e.currentTarget.playbackRate = rate;
              }}
            />
            {overlay && (
              <svg
                viewBox={`0 0 ${job.width} ${job.height}`}
                preserveAspectRatio="xMidYMid meet"
              >
                {visible.map(({ t, box: [x, y, u, v] }) => (
                  <g
                    key={t.id}
                    className={t.status + (t.id === chosen ? " selected" : "")}
                    onClick={() => choose(t.id)}
                  >
                    <rect x={x} y={y} width={u - x} height={v - y} />
                    <text
                      x={x}
                      y={y - job.width / 200}
                      fontSize={job.width / 68}
                    >
                      {t.plate || "unreadable"}
                    </text>
                  </g>
                ))}
              </svg>
            )}
          </div>
          <div className="transport">
            <button
              aria-label="Previous event"
              title="Previous event"
              onClick={() => jump(-1)}
            >
              <Icon name="first" />
            </button>
            <button
              aria-label="Step back"
              title="Step back"
              onClick={() => step(-1)}
            >
              <Icon name="back" />
            </button>
            <button
              className="primary"
              aria-label={playing ? "Pause" : "Play"}
              onClick={toggle}
            >
              <Icon name={playing ? "pause" : "play"} />
            </button>
            <button
              aria-label="Step forward"
              title="Step forward"
              onClick={() => step(1)}
            >
              <Icon name="next" />
            </button>
            <button
              aria-label="Next event"
              title="Next event"
              onClick={() => jump(1)}
            >
              <Icon name="last" />
            </button>
            <output aria-label="Position">
              {clock(time)}.
              {String(Math.floor((time % 1) * 100)).padStart(2, "0")}
            </output>
            <label>
              Speed{" "}
              <select
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
              >
                {[0.1, 0.25, 0.5, 1, 1.5, 2].map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={overlay}
                onChange={(e) => setOverlay(e.target.checked)}
              />{" "}
              Boxes
            </label>
          </div>
        </div>
      </div>

      <Panel
        className="timeline-panel"
        title="Timeline"
        actions={
          <>
            <span
              className="segmented"
              role="group"
              aria-label="Filter timeline"
            >
              {(["", ...STATUS] as const).map((s) => (
                <button
                  key={s}
                  aria-pressed={filter === s}
                  onClick={() => setFilter(s)}
                  title={s ? title(s) : "All tracks"}
                >
                  {s ? <i className={"dot " + s} /> : "All"}
                  <span>
                    {s
                      ? tracks.filter((t) => t.status === s).length
                      : tracks.length}
                  </span>
                  <b className="sr">{s ? title(s) : "All"}</b>
                </button>
              ))}
            </span>
            <label className="inline zoom">
              <Icon name="zoom" />
              <input
                type="range"
                aria-label="Timeline zoom"
                min={1}
                max={8}
                step={0.5}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
              />
              <output>{zoom}×</output>
            </label>
          </>
        }
      >
        <div className="timeline">
          <input
            type="range"
            aria-label="Scrub recording"
            min={0}
            max={job.seconds}
            step={1 / job.fps}
            value={time}
            style={{ "--part": time / job.seconds } as React.CSSProperties}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <div className="scroller" ref={scroller}>
            <div className="zoomed" style={{ width: zoom * 100 + "%" }}>
              <div
                className="ruler"
                aria-hidden
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  seek(((e.clientX - r.left) / r.width) * job.seconds);
                }}
              >
                {ticks.map((t) => (
                  <span key={t} style={{ left: percentOf(t * 1000) }}>
                    {clock(t)}
                    {t % 1 ? ".5" : ""}
                  </span>
                ))}
              </div>
              <div className="lanes">
                <i
                  className="playhead"
                  style={{ left: percentOf(time * 1000) }}
                />
                {rows.map((lane, i) => (
                  <div className="lane" key={i}>
                    {lane.map((t) => (
                      <button
                        key={t.id}
                        className={
                          "span " +
                          t.status +
                          (t.id === chosen ? " selected" : "") +
                          (time * 1000 >= t.first_ms && time * 1000 <= t.last_ms
                            ? " lit"
                            : "")
                        }
                        style={{
                          left: percentOf(t.first_ms),
                          width: percentOf(
                            Math.max(t.last_ms - t.first_ms, job.seconds * 8),
                          ),
                        }}
                        title={`Track ${t.track}, ${clock(t.first_ms / 1000)}`}
                        aria-label={`Track ${t.track} ${t.status} at ${clock(t.first_ms / 1000)}`}
                        onClick={() => pick(t)}
                      >
                        <span>{t.plate || "?"}</span>
                      </button>
                    ))}
                  </div>
                ))}
                {track && (
                  <div className="lane reads" aria-label="Recognition events">
                    {track.evidence.map((r) => (
                      <button
                        key={r.frame}
                        style={{
                          left: percentOf((1000 * r.frame) / job.fps),
                        }}
                        title={`Read at ${clock(r.frame / job.fps)}, ${Math.round(r.ocr * 100)}%`}
                        aria-label={`Recognition event at ${clock(r.frame / job.fps)}`}
                        onClick={() => seek(r.frame / job.fps)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          <p className="note">
            Rose marks show when the selected plate was read.
          </p>
        </div>
      </Panel>

      <Panel
        className="bin"
        title="Tracks"
        actions={<span className="note">{shown.length}</span>}
      >
        <ol className="tracklist">
          {shown.map((t) => (
            <li key={t.id}>
              <button aria-pressed={t.id === chosen} onClick={() => pick(t)}>
                <img
                  loading="lazy"
                  alt=""
                  src={`/api/sightings/${t.id}/image`}
                />
                <Plate text={t.plate} status={t.status} />
                <small>
                  <i className={"dot " + t.status} />#{t.track} at{" "}
                  {clock(t.first_ms / 1000)}
                </small>
              </button>
            </li>
          ))}
        </ol>
      </Panel>
      <Panel className="now-panel" title="On screen now">
        {visible.length ? (
          <div className="chips">
            {visible.map(({ t, box }) => (
              <button
                key={t.id}
                onClick={() => choose(t.id)}
                aria-pressed={t.id === chosen}
              >
                <Plate text={t.plate} status={t.status} />
                <small>
                  #{t.track}, {Math.round(box[2] - box[0])} ×{" "}
                  {Math.round(box[3] - box[1])} px
                </small>
              </button>
            ))}
          </div>
        ) : (
          <Empty>No stored plate position at this moment.</Empty>
        )}
        {tracks.some((t) => !t.full_path) && (
          <p className="note">
            Some tracks only stored the moments that were read, so their boxes
            appear intermittently.
          </p>
        )}
      </Panel>

      <aside className="inspector" aria-label="Track inspector">
        {track ? (
          <Inspector
            key={track.id}
            t={track}
            job={job.id}
            fps={job.fps}
            frame={frame}
            seek={seek}
          />
        ) : (
          <Empty>Select a track on the timeline or in the picture.</Empty>
        )}
      </aside>
    </div>
  );
}

function Inspector({
  t,
  job,
  fps,
  frame,
  seek,
}: {
  t: Track;
  job: string;
  fps: number;
  frame: number;
  seek: (s: number) => void;
}) {
  return (
    <Panel title={`Track ${t.track}`} actions={<Tag s={t.status} />}>
      <PlateButton
        text={t.plate}
        status={t.status}
        size="large"
        href={"#detail/" + t.id}
      />
      <div className="evidence-pair">
        <img
          className="crop"
          alt="Best plate crop"
          src={`/api/sightings/${t.id}/image`}
        />
        <Sight id={t.id} job={job} evidence={t.evidence} />
      </div>
      <dl className="facts">
        <dt>Seen</dt>
        <dd>
          {clock(t.first_ms / 1000)} to {clock(t.last_ms / 1000)} (
          {((t.last_ms - t.first_ms) / 1000).toFixed(1)} s)
        </dd>
        <dt>Observations</dt>
        <dd>
          {t.path.length} positions, {t.evidence.length} reads, {t.agree}{" "}
          agreeing
        </dd>
        <dt>OCR score</dt>
        <dd>
          <Meter n={t.confidence} />
        </dd>
        <dt>Outcome</dt>
        <dd>
          {t.reviewed
            ? "Set by manual review"
            : t.reason.replace(/frames/g, "reads")}
        </dd>
      </dl>
      <h3>Readings</h3>
      <ul className="readings">
        {t.evidence.map((r) => (
          <li key={r.frame}>
            <button
              aria-current={
                Math.abs(r.frame - frame) < 1.5 ? "true" : undefined
              }
              onClick={() => seek(r.frame / fps)}
            >
              <span>{(r.frame / fps).toFixed(1)} s</span>
              <code>{r.raw || "nothing"}</code>
              <b>{Math.round(r.ocr * 100)}%</b>
            </button>
          </li>
        ))}
      </ul>
      <div className="row">
        <a className="button" href={"#review/" + t.id}>
          Review
        </a>
        <a
          className="button"
          href={"/api/export/sightings?ids=" + t.id}
          download
        >
          Export package
        </a>
      </div>
    </Panel>
  );
}
