/** One sighting, and the review queue that walks through unconfirmed ones. */
import { useEffect, useState } from "react";
import { clock } from "../format";
import { PlateButton } from "../pop";
import { setScene } from "../scene";
import { Sight } from "../sight";
import type { Detail, Hit } from "../types";
import {
  Empty,
  Loading,
  Modal,
  Panel,
  Plate,
  Problem,
  Tag,
  toast,
  useData,
  useLibrary,
} from "../ui";
import {
  Alternatives,
  Facts,
  DetectionFrame,
  History,
  ReviewForm,
  useDetail,
} from "./evidence";

function usePending() {
  const { version } = useLibrary();
  return useData<Hit[]>(
    "sightings?pending=true&sort=oldest",
    version,
    "pending",
  ).data;
}

/** The unconfirmed sighting after this one, wrapping to the start. */
function following(queue: Hit[] | undefined, id: number) {
  if (!queue?.length) return undefined;
  const at = queue.findIndex((h) => h.id === id);
  const rotated = [...queue.slice(at + 1), ...queue.slice(0, Math.max(0, at))];
  return rotated.find((h) => h.id !== id);
}

/** The crop is already known from the list, so it stands in place before the facts load. */
function Arriving({ id }: { id: string | number }) {
  return (
    <div className="sighting">
      <div className="profile-head" />
      <Panel title="Identity" className="identity">
        <img
          className="crop"
          data-subject
          alt="Selected plate"
          src={`/api/sightings/${id}/image`}
        />
        <Loading rows={5} />
      </Panel>
    </div>
  );
}

export function SightingPage({ id }: { id: string }) {
  const { version, refresh } = useLibrary();
  const { data: h, error } = useDetail(id, version);
  const queue = usePending();
  const [open, set] = useState(false);
  // The backdrop rests while footage plays.
  useEffect(() => () => setScene({ hold: false }), []);
  const [plate, setPlate] = useState("");
  if (!h) return error ? <Problem>{error}</Problem> : <Arriving id={id} />;
  const next = following(queue, h.id);
  return (
    <div className="sighting">
      <div className="profile-head">
        <PlateButton text={h.plate} status={h.status} size="large" />
        <Tag s={h.status} />
        {h.reviewed && <b>Manual decision</b>}
        <span className="grow" />
        <button
          className="primary"
          onClick={() => {
            setPlate(h.plate || "");
            set(true);
          }}
        >
          Review identity
        </button>
        <a
          className="button"
          href={"/api/export/sightings?ids=" + h.id}
          download
        >
          Export evidence
        </a>
        {h.vehicle_id && (
          <a className="button" href={"#vehicle/" + h.vehicle_id}>
            Open vehicle history
          </a>
        )}
        {next && (
          <a className="button" href={"#detail/" + next.id}>
            Next to review
          </a>
        )}
      </div>
      <DetectionFrame h={h} />
      <Panel title="Identity" className="identity">
        <img
          className="crop"
          data-subject
          alt="Selected plate"
          src={`/api/sightings/${h.id}/image`}
        />
        <Facts h={h} />
      </Panel>
      <Alternatives
        h={h}
        use={(text) => {
          setPlate(text);
          set(true);
        }}
      />
      <Panel title="Playback from this sighting" className="playback">
        <video
          key={h.id}
          controls
          muted
          preload="metadata"
          onPlay={() => setScene({ hold: true })}
          onPause={() => setScene({ hold: false })}
          src={`/api/jobs/${h.job_id}/play#t=${h.first_ms / 1000}`}
        />
      </Panel>
      <History h={h} />
      <Modal label="Review identity" open={open} close={() => set(false)}>
        <img
          className="crop"
          alt="Evidence"
          src={`/api/sightings/${h.id}/image`}
        />
        <ReviewForm
          key={h.history[0]?.id || 0}
          h={h}
          plate={plate}
          setPlate={setPlate}
          saved={() => {
            set(false);
            refresh();
          }}
        />
      </Modal>
    </div>
  );
}

function Desk({ h, next, done }: { h: Detail; next?: Hit; done: () => void }) {
  const [plate, setPlate] = useState(h.plate || "");
  /** Put a reading into the form, which is usually scrolled out of sight. */
  function use(text: string) {
    setPlate(text);
    const input = document.querySelector<HTMLInputElement>(
      ".review-form .plate-input",
    );
    input?.scrollIntoView({ block: "center" });
    input?.focus({ preventScroll: true });
    toast(`${text} filled in. Add a reason and save.`);
  }
  return (
    <div className="desk">
      <div className="evidence">
        <Panel
          className="subject"
          title={`Track ${h.track}, ${h.name} at ${clock(h.first_ms / 1000)}`}
          actions={
            <>
              <Tag s={h.status} />
              <a
                className="button"
                href={`#investigate/${h.job_id}@${h.first_ms / 1000}`}
              >
                Watch
              </a>
              {next && (
                <a className="button" href={"#review/" + next.id}>
                  Skip
                </a>
              )}
            </>
          }
        >
          <img
            className="crop"
            data-subject
            alt="Best plate crop"
            src={`/api/sightings/${h.id}/image`}
          />
          <div className="beside">
            <Sight id={h.id} job={h.job_id} evidence={h.evidence} />
            <Facts h={h} />
          </div>
        </Panel>
        <DetectionFrame h={h} />
        <Alternatives h={h} use={use} />
        <History h={h} />
      </div>
      <Panel title="Decide" className="decide">
        <ReviewForm
          key={h.history[0]?.id || 0}
          h={h}
          plate={plate}
          setPlate={setPlate}
          saved={done}
        />
      </Panel>
    </div>
  );
}

export function ReviewCentre({ id }: { id?: string }) {
  const { version, refresh } = useLibrary();
  const queue = usePending();
  const current = id ? Number(id) : queue?.[0]?.id;
  const { data: h, error } = useDetail(current, version);
  const next = current ? following(queue, current) : undefined;
  useEffect(() => {
    document
      .querySelector(".queue-list [aria-current]")
      ?.scrollIntoView({ block: "nearest" });
  }, [current, queue?.length]);
  if (!queue) return <Loading rows={6} />;
  if (!current) return <Empty>Nothing is waiting for review.</Empty>;
  return (
    <div className="review-layout">
      <Panel
        title={`${queue.length} waiting`}
        className="queue-list"
        actions={
          <span className="note">
            {Math.max(
              0,
              queue.findIndex((q) => q.id === current),
            ) + 1}{" "}
            of {queue.length}
          </span>
        }
      >
        <ol>
          {queue.map((q) => (
            <li key={q.id}>
              <a
                data-morph={"hit-" + q.id}
                href={"#review/" + q.id}
                aria-current={q.id === current ? "true" : undefined}
              >
                <img
                  loading="lazy"
                  alt=""
                  src={`/api/sightings/${q.id}/image`}
                />
                <Plate text={q.plate} status={q.status} />
              </a>
            </li>
          ))}
        </ol>
      </Panel>
      <div>
        <Problem>{error}</Problem>
        {h ? (
          <Desk
            key={h.id}
            h={h}
            next={next}
            done={() => {
              refresh();
              location.hash = next ? "review/" + next.id : "review";
            }}
          />
        ) : (
          !error && (
            <div className="desk">
              <Panel title="Loading evidence" className="subject">
                <img
                  className="crop"
                  data-subject
                  alt="Best plate crop"
                  src={`/api/sightings/${current}/image`}
                />
                <Loading rows={4} />
              </Panel>
            </div>
          )
        )}
      </div>
    </div>
  );
}
