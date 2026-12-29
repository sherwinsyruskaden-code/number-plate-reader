import React, { useEffect, useState } from "react";
import { clock, percent, stamp } from "../format";
import { setScene } from "../scene";
import type { Job } from "../types";
import {
  Empty,
  Icon,
  Modal,
  Panel,
  Problem,
  send,
  size,
  Tag,
  toast,
  useLibrary,
} from "../ui";

function Upload() {
  const { refresh } = useLibrary();
  const [files, setFiles] = useState<
    { name: string; progress: number; error?: string }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  /** Files held over the page brighten the horizon behind it. */
  const hover = (on: boolean) => {
    setOver(on);
    setScene({ lift: on });
  };
  useEffect(() => () => setScene({ lift: false }), []);
  async function upload(list: File[]) {
    if (busy || !list.length) return;
    setBusy(true);
    setFiles(list.map((f) => ({ name: f.name, progress: 0 })));
    for (const [i, f] of list.entries()) {
      const update = (progress: number, error?: string) =>
        setFiles((old) =>
          old.map((x, k) => (k === i ? { name: x.name, progress, error } : x)),
        );
      if (!/\.(mp4|avi)$/i.test(f.name) || f.size > 500000000) {
        update(0, "Choose MP4 or AVI up to 500 MB.");
        continue;
      }
      await new Promise<void>((resolve) => {
        const req = new XMLHttpRequest(),
          body = new FormData();
        body.append("file", f);
        req.open("POST", "/api/videos");
        req.upload.onprogress = (e) => {
          if (e.lengthComputable)
            update(Math.min(99, Math.floor((100 * e.loaded) / e.total)));
        };
        req.onload = () => {
          if (req.status === 202) {
            update(100);
            toast(f.name + " uploaded");
            refresh();
          } else {
            try {
              update(0, JSON.parse(req.responseText).detail);
            } catch {
              update(0, "Upload rejected");
            }
          }
          resolve();
        };
        req.onerror = () => {
          update(0, "Local server unavailable");
          resolve();
        };
        req.send(body);
      });
    }
    setBusy(false);
  }
  return (
    <Panel className="intake">
      <label
        className={"drop" + (over ? " over" : "") + (busy ? " busy" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          hover(true);
        }}
        onDragLeave={() => hover(false)}
        onDrop={(e) => {
          e.preventDefault();
          hover(false);
          upload(Array.from(e.dataTransfer.files));
        }}
      >
        <span className="aperture" aria-hidden>
          <Icon name="upload" size={24} />
        </span>
        <span>
          <b>
            {busy
              ? "Uploading footage…"
              : "Drop recordings here or choose files"}
          </b>
          <small>
            MP4 or AVI, up to 500 MB, 5 minutes and 4K each. Footage stays on
            this computer.
          </small>
        </span>
        <input
          type="file"
          multiple
          disabled={busy}
          accept=".mp4,.avi"
          aria-label="Choose footage"
          onChange={(e) => {
            upload(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
      </label>
      {files.map((f, i) => (
        <div className="upload" key={i}>
          <span>{f.name}</span>
          {f.error ? (
            <span role="alert">{f.error}</span>
          ) : (
            <>
              <progress max="100" value={f.progress} />
              <b>{f.progress === 100 ? "Uploaded" : f.progress + "%"}</b>
            </>
          )}
        </div>
      ))}
    </Panel>
  );
}

export function DeleteRecording({
  job,
  close,
}: {
  job: Job | null;
  close: () => void;
}) {
  const { refresh } = useLibrary();
  const [typed, type] = useState("");
  const [error, fail] = useState("");
  async function remove(e: React.FormEvent) {
    e.preventDefault();
    const problem = await send(`jobs/${job!.id}`, "DELETE", { confirm: typed });
    fail(problem);
    if (!problem) {
      type("");
      toast(job!.name + " deleted");
      close();
      refresh();
    }
  }
  return (
    <Modal label="Delete recording" open={!!job} close={close}>
      {job && (
        <form onSubmit={remove}>
          <p>
            This permanently removes the footage, its {job.count} sightings,
            evidence images, annotated video and review decisions. It cannot be
            undone. Export anything you need first.
          </p>
          <label>
            <span>
              Type <code>{job.name}</code> to confirm
            </span>
            <input value={typed} onChange={(e) => type(e.target.value)} />
          </label>
          <Problem>{error}</Problem>
          <button className="danger" disabled={typed !== job.name}>
            Delete permanently
          </button>
        </form>
      )}
    </Modal>
  );
}

export default function Videos() {
  const { jobs, refresh } = useLibrary();
  const [q, query] = useState("");
  const [grid, setGrid] = useState(localStorage.getItem("library") === "grid");
  const layout = (on: boolean) => {
    setGrid(on);
    localStorage.setItem("library", on ? "grid" : "list");
  };
  const [error, fail] = useState("");
  const [doomed, setDoomed] = useState<Job | null>(null);
  const shown = jobs.filter((j) =>
    j.name.toLowerCase().includes(q.toLowerCase()),
  );
  async function manage(j: Job) {
    fail(
      await send(
        `jobs/${j.id}/${j.status === "queued" ? "hold" : "retry"}`,
        "POST",
      ),
    );
    refresh();
  }
  return (
    <>
      <Upload />
      <Panel
        className="shelf"
        title="Processing queue"
        actions={
          <>
            <span className="segmented" role="group" aria-label="Layout">
              <button
                aria-label="List"
                aria-pressed={!grid}
                onClick={() => layout(false)}
              >
                <Icon name="list" />
              </button>
              <button
                aria-label="Grid"
                aria-pressed={grid}
                onClick={() => layout(true)}
              >
                <Icon name="grid" />
              </button>
            </span>
            <input
              type="search"
              aria-label="Search recordings"
              placeholder="Search by file name"
              value={q}
              onChange={(e) => query(e.target.value)}
            />
          </>
        }
      >
        <Problem>{error}</Problem>
        {!shown.length && (
          <Empty>
            {jobs.length
              ? "No recording matches."
              : "Upload a recording to begin."}
          </Empty>
        )}
        <ul className={"library" + (grid ? " grid-view" : "")}>
          {shown.map((j) => (
            <li
              className={"job " + j.status}
              key={j.id}
              data-morph={"job-" + j.id}
            >
              <a
                className="thumb"
                href={"#video/" + j.id}
                aria-label={"Open " + j.name}
                data-tilt="9"
              >
                {j.status === "processing" && (
                  /* The picture lights up from the left as far as the work has gone. */
                  <i
                    className="unlit"
                    style={{ transform: `scaleX(${1 - j.progress})` }}
                  />
                )}
                <img
                  loading="lazy"
                  alt=""
                  src={`/api/jobs/${j.id}/thumbnail`}
                />
                <span>{clock(j.seconds)}</span>
              </a>
              <div className="about">
                <a href={"#video/" + j.id}>{j.name}</a>
                <small>
                  {j.width} × {j.height}, {j.fps.toFixed(1)} fps,{" "}
                  {size(j.bytes)}, uploaded {stamp(j.created)} UTC
                </small>
                {j.status === "done" && (
                  <small>
                    {j.elapsed
                      ? `Processed in ${Math.round(j.elapsed)} s`
                      : "Processing time not recorded"}
                    {j.model
                      ? ` with ${j.model.replace("-license-plate-end2end", "")}`
                      : ""}
                  </small>
                )}
                {j.status === "processing" && (
                  <div className="stage-progress">
                    <progress value={j.progress} />
                    <small>
                      {j.progress < 0.85
                        ? "Step 1 of 2: tracking and reading plates"
                        : "Step 2 of 2: rendering annotations"}
                      , {percent(j.progress)}
                    </small>
                  </div>
                )}
                {j.error && <small role="alert">{j.error}</small>}
              </div>
              <Tag s={j.status} />
              <span className="count">
                {j.status === "done" ? j.count + " sightings" : ""}
              </span>
              <div className="actions">
                {j.status === "done" && (
                  <>
                    <a className="button" href={"#video/" + j.id}>
                      Investigate
                    </a>
                    <a
                      className="button"
                      download={j.name + "-annotated.mp4"}
                      href={`/api/jobs/${j.id}/play`}
                    >
                      Annotated
                    </a>
                  </>
                )}
                {["failed", "queued", "held"].includes(j.status) && (
                  <button onClick={() => manage(j)}>
                    {j.status === "queued"
                      ? "Hold"
                      : j.status === "held"
                        ? "Resume"
                        : "Retry"}
                  </button>
                )}
                {j.status !== "processing" && (
                  <button
                    className="ghost round"
                    aria-label={"Delete " + j.name}
                    onClick={() => setDoomed(j)}
                  >
                    <Icon name="trash" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <DeleteRecording job={doomed} close={() => setDoomed(null)} />
    </>
  );
}
