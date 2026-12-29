import "@fontsource-variable/mona-sans/wdth.css";
import "@fontsource-variable/overpass-mono/wght.css";
import "@fontsource/barlow-semi-condensed/latin-600.css";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReviewCentre, SightingPage } from "./pages/detail";
import Investigate from "./pages/investigate";
import Overview from "./pages/overview";
import Sightings from "./pages/sightings";
import { Directory, VehicleProfile } from "./pages/vehicles";
import Videos from "./pages/videos";
import { Dock } from "./dock";
import { followPointer, travel } from "./motion";
import { PlatePop } from "./pop";
import { scene, setScene } from "./scene";
import { lightUp } from "./stage";
import "./styles/index.css";
import type { Job } from "./types";
import { Icon, Library, Loading, Problem, Toasts, useData } from "./ui";

/* page, label, icon, section */
const PAGES: [string, string, string, string][] = [
  ["overview", "Overview", "overview", "Overview"],
  ["videos", "Videos", "videos", "Videos"],
  ["investigate", "Investigate", "investigate", "Investigate"],
  ["sightings", "Sightings", "sightings", "Plates"],
  ["vehicles", "Vehicles", "vehicles", "Plates"],
  ["review", "Review", "review", "Plates"],
];
const SECTIONS = [...new Set(PAGES.map((p) => p[3]))].map((name) => {
  const first = PAGES.find((p) => p[3] === name)!;
  return {
    name,
    href: "#" + first[0],
    icon: name === "Plates" ? "plates" : first[2],
  };
});
const TITLES: Record<string, string> = {
  overview: "Overview",
  videos: "Video library",
  investigate: "Investigation",
  video: "Investigation",
  vehicles: "Vehicles",
  vehicle: "Vehicle history",
  sightings: "Sightings",
  detail: "Sighting details",
  review: "Review centre",
};
const SECTION: Record<string, string> = {
  video: "investigate",
  vehicle: "vehicles",
  detail: "sightings",
};

/** The canvas is empty until the renderer arrives; a painted sky in the CSS stands in for it. */
function Backdrop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) lightUp(canvas.current);
  }, []);
  return (
    <div className="backdrop" aria-hidden>
      <canvas ref={canvas} />
    </div>
  );
}

function App() {
  const [route, go] = useState(location.hash);
  const [tick, bump] = useState(0);
  const [dark, setDark] = useState(scene.dark);
  const refresh = () => bump((t) => t + 1);
  useEffect(() => {
    let shown = location.hash;
    const change = () => {
      const from = shown;
      shown = location.hash;
      travel(from, shown, () => {
        go(shown);
        window.scrollTo(0, 0);
      });
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("theme", dark ? "dark" : "light");
    setScene({ dark });
  }, [dark]);
  const jr = useData<Job[]>("jobs", String(tick), "jobs");
  // Poll again only after the last reply, so a slow response is never cancelled.
  useEffect(() => {
    if (!jr.data && !jr.error) return;
    const id = setTimeout(refresh, 2000);
    return () => clearTimeout(id);
  }, [jr]);
  const jobs = jr.data || [];
  const version = jobs
    .map((j) => j.id + j.status + j.count + j.revision)
    .join();
  const [page, argument = ""] = (route.slice(1) || "overview").split("/");
  const [id, at] = argument.split("@");
  const section = SECTION[page] || page;
  const here = PAGES.find((p) => p[0] === section) || PAGES[0];
  const working = jobs.find((j) => j.status === "processing");
  useEffect(() => {
    setScene({ mood: section });
  }, [section]);
  useEffect(() => {
    setScene({ work: working ? working.progress : null });
  }, [working?.id, working?.progress]);
  const siblings = PAGES.filter((p) => p[3] === here[3]);
  useEffect(() => {
    document.title = TITLES[page] || "Overview";
  }, [page]);

  const view = () => {
    switch (page) {
      case "videos":
        return <Videos />;
      case "investigate":
      case "video":
        return (
          <Investigate
            key={argument}
            id={id || undefined}
            at={at ? Number(at) : undefined}
          />
        );
      case "vehicles":
        return <Directory />;
      case "vehicle":
        return <VehicleProfile key={id} id={id} />;
      case "sightings":
        return <Sightings key={id} pending={id === "pending"} />;
      case "detail":
        return <SightingPage key={id} id={id} />;
      case "review":
        return <ReviewCentre id={id || undefined} />;
      default:
        return <Overview />;
    }
  };
  const link = jr.error ? "Offline" : jr.data ? "API connected" : "Connecting";
  return (
    <Library.Provider value={{ jobs, version, refresh }}>
      <a
        className="skip"
        href="#main"
        onClick={(e) => (
          e.preventDefault(),
          document.getElementById("main")?.focus()
        )}
      >
        Skip to content
      </a>
      <Backdrop />
      <header className="topbar">
        <Dock items={SECTIONS} current={here[3]} />
        <div className="tools">
          {working && (
            <a className="processing-pill" href="#videos">
              <i />
              Processing {Math.round(100 * working.progress)}%
            </a>
          )}
          {page !== "videos" && (
            <a className="button primary" href="#videos">
              <Icon name="upload" />
              Upload videos
            </a>
          )}
          <span
            className={"status " + (jr.error ? "bad" : jr.data ? "ok" : "")}
            title={link}
          >
            <i />
            <span className="sr">{link}</span>
          </span>
          <button
            className="ghost round"
            aria-label="Dark theme"
            aria-pressed={dark}
            title={dark ? "Use the light theme" : "Use the dark theme"}
            onClick={() => setDark(!dark)}
          >
            <Daylight />
          </button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <div className="page-head">
          <h1>
            {page === "sightings" && id === "pending"
              ? "Needs review"
              : TITLES[page] || "Overview"}
          </h1>
          {siblings.length > 1 && (
            <nav className="subnav" aria-label={here[3]}>
              {siblings.map(([key, label]) => (
                <a
                  key={key}
                  href={"#" + key}
                  aria-current={section === key ? "page" : undefined}
                >
                  {label}
                </a>
              ))}
            </nav>
          )}
        </div>
        <Problem>
          {jr.error && (
            <>
              {jr.error}{" "}
              <button onClick={() => location.reload()}>Reload</button>
            </>
          )}
        </Problem>
        <div className="view" key={page}>
          {jr.data ? view() : !jr.error && <Loading rows={6} />}
        </div>
      </main>
      <Toasts />
      <PlatePop />
    </Library.Provider>
  );
}
/** The sun sets behind its horizon when the theme turns dark. */
const Daylight = () => (
  <svg className="daylight" viewBox="0 0 24 24" aria-hidden>
    <clipPath id="above">
      <path d="M0 0h24v15H0z" />
    </clipPath>
    <g clipPath="url(#above)">
      <circle cx="12" cy="11" r="4.6" />
    </g>
    <path d="M3 16.5h18M8 20h8" />
  </svg>
);

/* One orchestrated arrival per visit; the class goes away so nothing replays it. */
document.documentElement.classList.add("arriving");
setTimeout(() => document.documentElement.classList.remove("arriving"), 1800);
document.documentElement.dataset.theme = scene.dark ? "dark" : "light";
followPointer();
createRoot(document.getElementById("root")!).render(<App />);
