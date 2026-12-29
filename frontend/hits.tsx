/** The sightings table, shared by the overview and the sightings page. */
import { clock } from "./format";
import { PlateButton } from "./pop";
import type { Hit } from "./types";
import { Empty, Meter, Tag } from "./ui";

const COLUMNS: [string, string?, string?][] = [
  ["Detection"],
  ["Registration", "plate"],
  ["Status"],
  ["OCR score", "score", "weakest"],
  ["Recording", "newest", "oldest"],
  ["Offset"],
  [""],
];

export function HitTable({
  items,
  pick,
  sort,
  onSort,
  peek,
}: {
  sort?: string;
  onSort?: (sort: string) => void;
  peek?: (h: Hit) => void;
  items: Hit[];
  pick?: { ids: Set<number>; toggle: (id: number) => void };
}) {
  if (!items.length) return <Empty>No sightings match this view.</Empty>;
  return (
    <div className="scroll">
      <table className="hits" role="table">
        <thead role="rowgroup">
          <tr role="row">
            {pick && <th role="columnheader" aria-label="Select" />}
            {COLUMNS.map(([label, one, two]) => (
              <th
                key={label}
                role="columnheader"
                className={onSort && one ? "sortable" : undefined}
                aria-sort={
                  sort === one
                    ? one === "plate" || one === "weakest"
                      ? "ascending"
                      : "descending"
                    : sort && sort === two
                      ? "ascending"
                      : undefined
                }
              >
                {onSort && one ? (
                  <button
                    className="sort"
                    onClick={() => onSort(sort === one && two ? two : one)}
                  >
                    {label}
                  </button>
                ) : (
                  label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {items.map((h) => (
            <tr
              key={h.id}
              role="row"
              data-morph={"hit-" + h.id}
              className={
                (peek ? "peekable" : "") +
                (pick?.ids.has(h.id) ? " picked" : "")
              }
              onClick={(e) => {
                if (!(e.target as HTMLElement).closest("a,input,button,label"))
                  peek?.(h);
              }}
            >
              {pick && (
                <td role="cell" className="c-pick">
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`Select sighting ${h.id}`}
                      checked={pick.ids.has(h.id)}
                      onChange={() => pick.toggle(h.id)}
                    />
                  </label>
                </td>
              )}
              <td role="cell" className="c-crop">
                <a href={"#detail/" + h.id}>
                  <img
                    loading="lazy"
                    alt="Plate crop"
                    src={`/api/sightings/${h.id}/image`}
                  />
                </a>
              </td>
              <td role="cell" className="c-plate">
                <PlateButton
                  text={h.plate}
                  status={h.status}
                  href={"#detail/" + h.id}
                />
              </td>
              <td role="cell" className="c-status">
                <Tag s={h.status} />
                {h.reviewed && <small> Manual</small>}
              </td>
              <td role="cell" className="c-score">
                <Meter n={h.confidence} />
              </td>
              <td role="cell" className="c-from">
                <a href={`#investigate/${h.job_id}@${h.first_ms / 1000}`}>
                  {h.name}
                </a>
              </td>
              <td role="cell" className="c-at">
                {clock(h.first_ms / 1000)}
              </td>
              <td role="cell" className="c-open">
                <a className="link" href={"#detail/" + h.id}>
                  Open
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
