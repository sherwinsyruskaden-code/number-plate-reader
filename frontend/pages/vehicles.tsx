import { useState } from "react";
import { clock, percent, stamp } from "../format";
import { PlateButton } from "../pop";
import type { Candidate, Decision, Hit, Vehicle } from "../types";
import {
  Empty,
  Loading,
  Meter,
  Panel,
  Problem,
  Stat,
  Tag,
  useData,
  useLibrary,
} from "../ui";

const COLUMNS = [
  "Evidence",
  "Registration",
  "Sightings",
  "Recordings",
  "First upload",
  "Last upload",
  "Open",
];

export function Directory() {
  const { version } = useLibrary();
  const [q, query] = useState(sessionStorage.getItem("vq") || "");
  const [sort, order] = useState("latest");
  const { data, error } = useData<Vehicle[]>("vehicles", version, "vehicles");
  const hits = useData<Hit[]>(
    "sightings?status=confirmed",
    version,
    "crops",
  ).data;
  const crop = new Map(hits?.map((h) => [h.vehicle_id, h.id]));
  if (!data) return error ? <Problem>{error}</Problem> : <Loading rows={6} />;
  const needle = q.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const shown = data
    .filter((v) => v.plate.includes(needle))
    .sort((a, b) =>
      sort === "plate"
        ? a.plate.localeCompare(b.plate)
        : sort === "count"
          ? b.count - a.count
          : b.latest.localeCompare(a.latest),
    );
  return (
    <Panel
      className="directory"
      title={`${shown.length} confirmed registrations`}
      actions={
        <>
          <input
            type="search"
            placeholder="Search registration"
            aria-label="Search registration"
            value={q}
            onChange={(e) => {
              query(e.target.value);
              sessionStorage.setItem("vq", e.target.value);
            }}
          />
          <select
            aria-label="Sort vehicles"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="latest">Most recent</option>
            <option value="count">Most sightings</option>
            <option value="plate">Registration A to Z</option>
          </select>
        </>
      }
    >
      <p className="note">
        Grouped by identical confirmed text. That does not prove one physical
        vehicle.
      </p>
      {shown.length ? (
        <table className="garage" role="table">
          <thead role="rowgroup">
            <tr role="row">
              {COLUMNS.map((t) => (
                <th key={t} role="columnheader">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {shown.map((v) => (
              <tr
                key={v.id}
                role="row"
                data-tilt="8"
                data-morph={"vehicle-" + v.id}
              >
                <td role="cell" className="c-crop">
                  {crop.has(v.id) && (
                    <img
                      loading="lazy"
                      alt=""
                      src={`/api/sightings/${crop.get(v.id)}/image`}
                    />
                  )}
                </td>
                <td role="cell" className="c-plate">
                  <PlateButton
                    part
                    text={v.plate}
                    href={"#vehicle/" + v.id}
                    action="Vehicle history"
                  />
                </td>
                <td role="cell" data-label="Sightings">
                  {v.count}
                </td>
                <td role="cell" data-label="Recordings">
                  {v.videos}
                </td>
                <td role="cell" data-label="First upload">
                  {stamp(v.first)}
                </td>
                <td role="cell" data-label="Last upload">
                  {stamp(v.latest)}
                </td>
                <td role="cell" className="c-open">
                  <a className="link" href={"#vehicle/" + v.id}>
                    History
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty>No matching vehicles</Empty>
      )}
    </Panel>
  );
}

type Profile = {
  plate: string;
  sightings: Hit[];
  reads: number;
  conflicts: Candidate[];
  history: Decision[];
};

export function VehicleProfile({ id }: { id: string }) {
  const { version } = useLibrary();
  const { data: v, error } = useData<Profile>(
    "vehicles/" + id,
    version,
    "vehicle" + id,
  );
  if (!v)
    return error ? (
      <Empty>No linked records. {error}</Empty>
    ) : (
      <Loading rows={5} />
    );
  const scores = v.sightings.flatMap((s) =>
    s.confidence == null ? [] : [s.confidence],
  );
  return (
    <>
      <div className="profile-hero">
        <div data-subject>
          <PlateButton text={v.plate} size="large" />
        </div>
        <a
          className="button primary"
          href={"/api/export/vehicles/" + id}
          download
        >
          Export evidence package
        </a>
      </div>
      <div className="stats glass">
        <Stat label="Sightings" value={v.sightings.length} />
        <Stat
          label="Recordings"
          value={new Set(v.sightings.map((s) => s.job_id)).size}
        />
        <Stat
          label="Mean OCR score"
          value={
            scores.length
              ? percent(scores.reduce((a, b) => a + b, 0) / scores.length)
              : "—"
          }
          note={v.reads + " plate reads"}
        />
        <Stat
          label="First upload"
          value={
            v.sightings.length
              ? stamp(v.sightings[0].created).slice(0, 10)
              : "—"
          }
        />
        <Stat
          label="Last upload"
          value={
            v.sightings.length
              ? stamp(v.sightings[v.sightings.length - 1].created).slice(0, 10)
              : "—"
          }
        />
      </div>
      <p className="note lead">
        These sightings carry the same confirmed text. Compare the evidence
        before treating them as one vehicle. Times are upload times in UTC and
        offsets within each recording, not capture times.
      </p>
      <Panel title="Linked sightings">
        <ol className="appearances">
          {v.sightings.map((s) => (
            <li key={s.id} data-morph={"hit-" + s.id}>
              <a href={"#detail/" + s.id}>
                <img
                  className="crop"
                  alt="Plate crop"
                  src={`/api/sightings/${s.id}/image`}
                />
                <img
                  className="frame"
                  loading="lazy"
                  alt="Full picture"
                  src={`/api/sightings/${s.id}/image?frame=true`}
                />
              </a>
              <div>
                <b>{s.name}</b>
                <small>
                  {stamp(s.created)} UTC, offset {clock(s.first_ms / 1000)}
                </small>
                <Meter n={s.confidence} />
                <Tag s={s.status} />
                {s.reviewed && <small>Manual decision</small>}
                <a
                  className="link"
                  href={`#investigate/${s.job_id}@${s.first_ms / 1000}`}
                >
                  Watch this moment
                </a>
              </div>
            </li>
          ))}
        </ol>
      </Panel>
      <div className="grid two">
        <Panel title="Conflicting readings">
          {v.conflicts.length ? (
            <table>
              <thead>
                <tr>
                  <th>Read as</th>
                  <th>Times read</th>
                  <th>Mean score</th>
                </tr>
              </thead>
              <tbody>
                {v.conflicts.map((c) => (
                  <tr key={c.text}>
                    <td>
                      <code>{c.text}</code>
                    </td>
                    <td>{c.count}</td>
                    <td>
                      <Meter n={c.score} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>Every read matched the registration.</Empty>
          )}
        </Panel>
        <Panel title="Manual review history">
          {v.history.length ? (
            <ol className="log">
              {v.history.map((x) => (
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
          ) : (
            <Empty>No one has changed this registration.</Empty>
          )}
        </Panel>
      </div>
    </>
  );
}
