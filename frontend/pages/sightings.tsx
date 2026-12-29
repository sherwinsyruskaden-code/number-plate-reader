import { useState } from "react";
import { clock, csvCell, percent, stamp } from "../format";
import { HitTable } from "../hits";
import { lift } from "../motion";
import { PlateButton } from "../pop";
import { Sight } from "../sight";
import type { Hit } from "../types";
import {
  Loading,
  Modal,
  Panel,
  Problem,
  Tag,
  useData,
  useLibrary,
} from "../ui";
import { useDetail } from "./evidence";

const EMPTY = { q: "", video: "", sort: "newest", page: 0 };
const PAGE = 20;
/** Filters survive opening a sighting and coming back. */
let remembered = { ...EMPTY };

function query(f: typeof EMPTY, pending: boolean) {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.video) p.set("video", f.video);
  if (pending) p.set("pending", "true");
  p.set("sort", f.sort);
  return p;
}

async function csv(params: URLSearchParams, ids: Set<number>) {
  const response = await fetch("/api/sightings?" + params);
  const all: Hit[] = await response.json();
  const rows = ids.size ? all.filter((h) => ids.has(h.id)) : all;
  const data = [
    [
      "Registration",
      "Status",
      "Video",
      "Upload UTC",
      "Offset ms",
      "OCR",
      "Reads",
      "Manual",
    ],
    ...rows.map((h) => [
      h.plate,
      h.status,
      h.name,
      h.created,
      h.first_ms,
      h.confidence,
      h.reads,
      h.reviewed,
    ]),
  ];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data.map((r) => r.map(csvCell).join(",")).join("\r\n")], {
      type: "text/csv",
    }),
  );
  a.download = "sightings.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export default function Sightings({ pending }: { pending: boolean }) {
  const { jobs, version } = useLibrary();
  const [f, set] = useState(remembered);
  const [ids, pick] = useState(new Set<number>());
  const [peek, setPeek] = useState<Hit | null>(null);
  const evidence = useDetail(peek?.id, version).data?.evidence;
  const change = (patch: Partial<typeof EMPTY>) => {
    remembered = { ...f, page: 0, ...patch };
    set(remembered);
  };
  const params = query(f, pending);
  const paged = new URLSearchParams(params);
  paged.set("limit", String(PAGE));
  paged.set("offset", String(f.page * PAGE));
  const { data, total, error } = useData<Hit[]>(
    "sightings?" + paged,
    version,
    "sightings" + pending,
  );
  const count = total ?? 0;
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const toggle = (id: number) => {
    const next = new Set(ids);
    next.has(id) ? next.delete(id) : next.add(id);
    pick(next);
  };
  return (
    <Panel
      title={data ? `${count} sightings` : "Sightings"}
      actions={
        <>
          {ids.size > 0 && (
            <>
              <span>{ids.size} selected</span>
              <a
                className="button"
                aria-disabled={ids.size > 40}
                href={
                  ids.size > 40
                    ? undefined
                    : "/api/export/sightings?ids=" + [...ids].join(",")
                }
                download
              >
                Export evidence (up to 40)
              </a>
              <button className="ghost" onClick={() => pick(new Set())}>
                Clear selection
              </button>
            </>
          )}
          <button disabled={!count} onClick={() => csv(params, ids)}>
            Export CSV
          </button>
        </>
      }
    >
      <div className="filters">
        <input
          type="search"
          placeholder="Search registration"
          aria-label="Search registration"
          value={f.q}
          onChange={(e) => change({ q: e.target.value })}
        />
        <label>
          Video
          <select
            aria-label="Video"
            value={f.video}
            onChange={(e) => change({ video: e.target.value })}
          >
            <option value="">All videos</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => {
            change(EMPTY);
            location.hash = "sightings";
          }}
        >
          Clear filters
        </button>
      </div>
      <Problem>{error}</Problem>
      {data ? (
        <HitTable
          items={data}
          pick={{ ids, toggle }}
          sort={f.sort}
          onSort={(sort) => change({ sort })}
          peek={(h) => lift("hit-" + h.id, () => setPeek(h))}
        />
      ) : (
        !error && <Loading rows={8} />
      )}
      {pages > 1 && (
        <nav className="pager" aria-label="Pages">
          <button
            disabled={!f.page}
            onClick={() => change({ page: f.page - 1 })}
          >
            Previous
          </button>
          <span>
            Page {f.page + 1} of {pages}
          </span>
          <button
            disabled={f.page + 1 >= pages}
            onClick={() => change({ page: f.page + 1 })}
          >
            Next
          </button>
        </nav>
      )}
      <Modal
        side
        label="Sighting preview"
        open={!!peek}
        close={() => setPeek(null)}
      >
        {peek && (
          <div className="peek">
            <img
              className="crop"
              data-subject
              alt="Plate crop"
              src={`/api/sightings/${peek.id}/image`}
            />
            <div className="profile-line">
              <PlateButton
                text={peek.plate}
                status={peek.status}
                size="large"
                href={"#detail/" + peek.id}
              />
              <Tag s={peek.status} />
            </div>
            <Sight
              inset
              key={peek.id}
              id={peek.id}
              job={peek.job_id}
              evidence={evidence}
              text={peek.plate}
              status={peek.status}
            />
            <dl className="facts">
              <dt>Recording</dt>
              <dd>{peek.name}</dd>
              <dt>Offset</dt>
              <dd>
                {clock(peek.first_ms / 1000)} to {clock(peek.last_ms / 1000)}
              </dd>
              <dt>Uploaded</dt>
              <dd>{stamp(peek.created)} UTC</dd>
              <dt>OCR score</dt>
              <dd>{percent(peek.confidence)}</dd>
              <dt>Agreeing reads</dt>
              <dd>
                {peek.agree} / {peek.reads}
              </dd>
              <dt>Decided by</dt>
              <dd>{peek.reviewed ? "A person" : "The model"}</dd>
            </dl>
            <div className="row">
              <a
                className="button"
                href={`#investigate/${peek.job_id}@${peek.first_ms / 1000}`}
              >
                Watch
              </a>
              <a className="button primary" href={"#review/" + peek.id}>
                Review
              </a>
            </div>
          </div>
        )}
      </Modal>
    </Panel>
  );
}
