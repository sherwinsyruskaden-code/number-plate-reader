/** Everything behind one decision, shared by the sighting page and the review centre. */
import React, { useState } from "react";
import { clock, percent, stamp } from "../format";
import { Sight } from "../sight";
import type { Detail } from "../types";
import { Empty, Meter, Panel, Problem, send, toast, useData } from "../ui";
import { disagreement } from "../video";

export function Facts({ h }: { h: Detail }) {
  return (
    <dl className="facts">
      <dt>Detector mean</dt>
      <dd>{percent(h.detector_mean)}</dd>
      <dt>Model OCR score</dt>
      <dd>{percent(h.confidence)}</dd>
      <dt>Agreeing reads</dt>
      <dd>
        {h.agree} / {h.reads}
      </dd>
      <dt>Current format</dt>
      <dd>{h.valid_format ? "Valid" : "Not valid"}</dd>
      <dt>Seen</dt>
      <dd>
        {clock(h.first_ms / 1000)} to {clock(h.last_ms / 1000)} in{" "}
        <a href={`#investigate/${h.job_id}@${h.first_ms / 1000}`}>{h.name}</a>
      </dd>
    </dl>
  );
}

export function Alternatives({
  h,
  use,
}: {
  h: Detail;
  use: (text: string) => void;
}) {
  const target = h.machine.plate;
  const columns = target
    ? disagreement(
        h.candidates.map((c) => ({ text: c.text, weight: c.frames || 1 })),
        target,
      )
    : [];
  return (
    <Panel
      title="Where the readings disagree"
      className="alternatives disagree"
    >
      {target ? (
        <>
          <div className="glyphs">
            {columns.map((c, i) => {
              const share = h.support[i] ?? 0;
              return (
                <span key={i} className={share < 0.7 ? "weak" : ""}>
                  <b>{c.chosen}</b>
                  <small>{percent(share)}</small>
                  {c.options
                    .filter((o) => o.char !== c.chosen)
                    .slice(0, 2)
                    .map((o) => (
                      <em key={o.char}>
                        {o.char} {percent(o.share)}
                      </em>
                    ))}
                </span>
              );
            })}
          </div>
          <p className="note">
            Share of same-length reads matching each position. This is
            agreement, not a probability.
          </p>
        </>
      ) : (
        <Empty>No usable text.</Empty>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Reading</th>
              <th>Times read</th>
              <th>Mean score</th>
              <th>Format</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {h.candidates.map((c) => (
              <tr key={c.text}>
                <td>
                  <code>{c.text}</code>
                  {c.text === target && <small> selected</small>}
                </td>
                <td>{c.frames}</td>
                <td>
                  <Meter n={c.score} />
                </td>
                <td>{c.valid ? "Valid" : "Invalid"}</td>
                <td>
                  <button
                    aria-label={`Use ${c.text}`}
                    onClick={() => use(c.text)}
                  >
                    Use
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function DetectionFrame({ h }: { h: Detail }) {
  return (
    <Panel title="Detection frame" className="detection">
      <Sight
        inset
        key={h.id}
        id={h.id}
        job={h.job_id}
        evidence={h.evidence}
        text={h.plate}
        status={h.status}
        alt="Highlighted plate"
      />
    </Panel>
  );
}

export function ReviewForm({
  h,
  plate,
  setPlate,
  saved,
}: {
  h: Detail;
  plate: string;
  setPlate: (v: string) => void;
  saved: () => void;
}) {
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const reviewer = String(form.get("reviewer"));
    localStorage.setItem("reviewer", reviewer);
    setBusy(true);
    const problem = await send(`sightings/${h.id}/review`, "POST", {
      plate,
      reviewer,
      reason: form.get("reason"),
      version: h.history[0]?.id || 0,
    });
    setBusy(false);
    fail(problem);
    if (!problem) {
      toast("Decision saved");
      saved();
    }
  }
  return (
    <form className="review-form" onSubmit={submit}>
      <label>
        Registration
        <input
          className="plate-input"
          maxLength={20}
          value={plate}
          onChange={(e) => setPlate(e.target.value.toUpperCase())}
        />
      </label>
      <label>
        Reviewer
        <input
          name="reviewer"
          maxLength={60}
          required
          defaultValue={localStorage.getItem("reviewer") || ""}
        />
      </label>
      <label>
        Reason
        <textarea
          name="reason"
          minLength={3}
          maxLength={300}
          required
          rows={2}
        />
      </label>
      <Problem>{error}</Problem>
      <button className="primary" disabled={busy}>
        Save decision
      </button>
      <p className="note">
        Saving links this sighting to the matching registration. The original
        model evidence is kept.
      </p>
    </form>
  );
}

export function History({ h }: { h: Detail }) {
  return h.history.length ? (
    <Panel title="Decision log" className="decisions">
      <ol className="log">
        {h.history.map((x) => (
          <li key={x.id}>
            <b>{x.reviewer}</b> <time>{stamp(x.created)} UTC</time>
            <div>
              <span>
                {x.before_text || "no read"} → {x.after_text}
              </span>{" "}
              ({x.after_status}). {x.reason}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  ) : null;
}

export function useDetail(id: string | number | undefined, tick: string) {
  return useData<Detail>(id ? `sightings/${id}` : "", tick, "detail" + id);
}
