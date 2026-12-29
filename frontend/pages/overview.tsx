import type React from "react";
import { clock } from "../format";
import { Flow } from "../flow";
import { HitTable } from "../hits";
import { PlateButton } from "../pop";
import type { Analytics, Hit } from "../types";
import { Empty, Loading, Panel, Stat, Tag, useData, useLibrary } from "../ui";

/** More lines than this would blur into one another. */
const SHOWN = 150;

export default function Overview() {
  const { jobs, version } = useLibrary();
  const stats = useData<Analytics>("analytics", version, "overview").data;
  const latest = useData<Hit[]>("sightings?limit=6", version, "latest").data;
  const waiting = useData<Hit[]>(
    "sightings?pending=true&sort=score&limit=6",
    version,
    "waiting",
  ).data;
  const flow = useData<Hit[]>(
    `sightings?sort=newest&limit=${SHOWN}`,
    version,
    "flow",
  ).data;
  if (!stats || !latest) return <Loading rows={6} />;
  const readings = flow?.reduce((n, h) => n + h.reads, 0);
  const heading = flow?.length
    ? `How ${readings} readings became ${stats.sightings > SHOWN ? "the latest " : ""}${flow.length} sightings`
    : "Sightings";
  const pending = stats.status.uncertain + stats.status.unreadable;
  // The three outcome tubes are as long as their share of all sightings.
  const shares = {
    "--confirmed-share": Math.max(1, stats.status.confirmed),
    "--uncertain-share": Math.max(1, stats.status.uncertain),
    "--unreadable-share": Math.max(1, stats.status.unreadable),
  } as React.CSSProperties;
  return (
    <>
      <Panel className="opening" title={heading}>
        {flow?.length ? (
          <>
            <p className="note">
              Each spark is one reading. Only readings that agree pass through
              the lens. Point at a line to see its plate.
            </p>
            <Flow hits={flow} jobs={jobs} />
          </>
        ) : flow ? (
          <Empty>
            <a href="#videos">Upload footage to see its first sightings</a>
          </Empty>
        ) : (
          <div className="flow" />
        )}
      </Panel>
      <div className="stats glass spectrum" style={shares}>
        <Stat
          label="Videos"
          value={jobs.length}
          href="#videos"
          note={clock(jobs.reduce((n, j) => n + j.seconds, 0)) + " of footage"}
        />
        <Stat
          label="Sightings"
          value={stats.sightings}
          href="#sightings"
          note={stats.reads + " plate reads"}
        />
        <Stat
          tone="confirmed"
          label="Confirmed"
          value={stats.status.confirmed}
          href="#vehicles"
          note={stats.vehicles + " linked registrations"}
        />
        <Stat
          tone="uncertain"
          label="Uncertain"
          value={stats.status.uncertain}
          href="#review"
          note="Text read, not proven"
        />
        <Stat
          tone="unreadable"
          label="Unreadable"
          value={stats.status.unreadable}
          href="#review"
          note="No usable text"
        />
        <Stat
          label="Reviewed by a person"
          value={stats.reviewed}
          href="#review"
          note={`${pending} still unconfirmed`}
        />
      </div>
      <Panel
        title="Waiting for review"
        actions={
          <a className="link" href="#review">
            Open queue
          </a>
        }
        className="rack"
      >
        {waiting?.length ? (
          <ol>
            {waiting.map((h) => (
              <li key={h.id} data-morph={"hit-" + h.id}>
                <a href={"#review/" + h.id}>
                  <span className="slide">
                    <img
                      loading="lazy"
                      alt=""
                      src={`/api/sightings/${h.id}/image`}
                    />
                  </span>
                  <Tag s={h.status} />
                  <small>
                    {h.name}, {clock(h.first_ms / 1000)}
                  </small>
                </a>
                <PlateButton
                  text={h.plate}
                  status={h.status}
                  href={"#review/" + h.id}
                  action="Review"
                />
              </li>
            ))}
          </ol>
        ) : waiting ? (
          <Empty>Nothing is waiting for review.</Empty>
        ) : (
          <Loading rows={3} />
        )}
      </Panel>
      <Panel
        title="Latest sightings"
        actions={
          <a className="link" href="#sightings">
            View all
          </a>
        }
      >
        <HitTable items={latest} />
      </Panel>
    </>
  );
}
