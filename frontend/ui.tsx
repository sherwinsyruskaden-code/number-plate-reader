/** The design system: one implementation of each control, state and chart. */
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clapperboard,
  Compass,
  LayoutGrid,
  List,
  Pause,
  Play,
  RectangleEllipsis,
  ScanSearch,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import { percent } from "./format";
import { hangPlate } from "./stage";
import type { Job, Status } from "./types";

export const Library = createContext<{
  jobs: Job[];
  version: string;
  refresh: () => void;
}>({ jobs: [], version: "", refresh: () => {} });
export const useLibrary = () => useContext(Library);

type Result<T> = { scope: string; data?: T; total?: number; error?: string };
/** Last good reply per scope, shown at once on the way back while a fresh one loads. */
const seen = new Map<string, Result<unknown>>();

/** Previous data stays on screen while a new query loads within one scope. */
export function useData<T>(url: string, tick = "", scope = url) {
  const [result, set] = useState<Result<T>>(
    () => (seen.get(scope) as Result<T>) || { scope: "" },
  );
  useEffect(() => {
    if (!url) return;
    const c = new AbortController();
    fetch("/api/" + url, { signal: c.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok || body === null)
          throw Error(body?.detail || `Request failed (${r.status})`);
        const fresh = {
          scope,
          data: body as T,
          total: Number(r.headers.get("x-total-count") ?? NaN),
        };
        seen.delete(scope);
        seen.set(scope, fresh);
        if (seen.size > 80) seen.delete(seen.keys().next().value!);
        set(fresh);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          set({
            scope,
            error:
              e.name === "TypeError"
                ? "The local server is not responding. Check that it is still running."
                : e.message,
          });
      });
    return () => c.abort();
  }, [url, tick, scope]);
  return result.scope === scope
    ? result
    : (seen.get(scope) as Result<T>) || { scope };
}

/** JSON request that resolves to an error message, or "" on success. */
export async function send(url: string, method: string, body: unknown = {}) {
  try {
    const r = await fetch("/api/" + url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      // Remembered replies may be out of date after a change.
      seen.clear();
      return "";
    }
    const detail = (await r.json().catch(() => null))?.detail;
    return typeof detail === "string" ? detail : "Check the required fields.";
  } catch {
    return "The local server is not responding.";
  }
}

const ICONS = {
  overview: Compass,
  videos: Clapperboard,
  investigate: ScanSearch,
  plates: RectangleEllipsis,
  upload: Upload,
  play: Play,
  pause: Pause,
  back: ChevronLeft,
  next: ChevronRight,
  first: ChevronsLeft,
  last: ChevronsRight,
  close: X,
  check: Check,
  trash: Trash2,
  grid: LayoutGrid,
  list: List,
  zoom: ZoomIn,
};
export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const Glyph = ICONS[name as keyof typeof ICONS];
  return <Glyph size={size} strokeWidth={1.6} aria-hidden />;
}

/** Short confirmation of something that just happened. */
export const toast = (message: string) =>
  dispatchEvent(new CustomEvent("toast", { detail: message }));
export function Toasts() {
  const [items, set] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    let id = 0;
    const add = (e: Event) => {
      const item = { id: ++id, text: (e as CustomEvent<string>).detail };
      set((old) => [...old, item]);
      setTimeout(() => set((old) => old.filter((x) => x !== item)), 3500);
    };
    addEventListener("toast", add);
    return () => removeEventListener("toast", add);
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id}>
          <Icon name="check" />
          {t.text}
        </div>
      ))}
    </div>
  );
}

export const STATUS: Status[] = ["confirmed", "uncertain", "unreadable"];
export const title = (s: string) => s[0].toUpperCase() + s.slice(1);

export function Tag({ s }: { s: string }) {
  return (
    <span className={"tag badge " + s}>
      <i />
      {title(s)}
    </span>
  );
}

/** A registration drawn like the plate it came from. */
export function Plate({
  text,
  status,
  size,
}: {
  text: string | null;
  status?: string;
  size?: "large";
}) {
  return (
    <span
      className={["plate", status, size, text ? "" : "blank"].join(" ").trim()}
    >
      <span>{text || "No read"}</span>
    </span>
  );
}

/** A registration pressed into metal. The text stays in the page for everyone else. */
export function EmbossedPlate({ text }: { text: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    let take: (() => void) | null = null;
    let gone = false;
    hangPlate(host.current!, text).then((down) => {
      if (!down) return setFlat(true);
      if (gone) down();
      else take = down;
    });
    return () => {
      gone = true;
      take?.();
    };
  }, [text]);
  if (flat) return <Plate text={text} size="large" />;
  return (
    <span className="plate embossed">
      <span className="press" ref={host} />
      <span className="sr">{text}</span>
    </span>
  );
}

export function Panel({
  title: heading,
  actions,
  children,
  className = "",
}: {
  title?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel glass " + className}>
      {(heading || actions) && (
        <header className="panel-head">
          <h2>{heading}</h2>
          {actions && <div className="actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  note,
  href,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  href?: string;
  tone?: string;
}) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </>
  );
  return href ? (
    <a className={"stat " + (tone || "")} href={href}>
      {body}
    </a>
  ) : (
    <div className={"stat " + (tone || "")}>{body}</div>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className="empty">{children}</div>
);
export const Loading = ({ rows = 3 }: { rows?: number }) => (
  <div className="skeleton" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <i key={i} />
    ))}
  </div>
);
export const Problem = ({ children }: { children: React.ReactNode }) =>
  children ? (
    <div role="alert" className="problem">
      {children}
    </div>
  ) : null;

export function Meter({ n }: { n: number | null | undefined }) {
  return (
    <span className="meter">
      <span>
        <i style={{ width: n == null ? 0 : percent(n) }} />
      </span>
      {percent(n ?? null)}
    </span>
  );
}

export function Modal({
  label,
  open,
  close,
  children,
  side,
}: {
  side?: boolean;
  label: string;
  open: boolean;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // The last contents stay until the closing movement is over.
  const [leaving, leave] = useState(false);
  const last = useRef<React.ReactNode>(null);
  if (open) last.current = children;
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open && ref.current?.open) ref.current.close();
    if (!open) {
      const id = setTimeout(() => leave(false), 260);
      return () => clearTimeout(id);
    }
    leave(true);
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={side ? "sheet drawer" : "sheet"}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      {(open || leaving) && (
        <>
          <header className="panel-head">
            <h2>{label}</h2>
            <button className="ghost round" aria-label="Close" onClick={close}>
              <Icon name="close" />
            </button>
          </header>
          {open ? children : last.current}
        </>
      )}
    </dialog>
  );
}
export const size = (bytes: number) =>
  bytes >= 1e9
    ? (bytes / 1e9).toFixed(1) + " GB"
    : (bytes / 1e6).toFixed(1) + " MB";
