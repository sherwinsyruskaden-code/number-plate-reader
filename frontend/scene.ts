/** What the interface tells the light field. The renderer loads later and listens for changes. */
export type Scene = {
  dark: boolean;
  /** The section on show; each one sits at a different height of the same light. */
  mood: string;
  /** Progress of the recording being processed or uploaded, or null when nothing is running. */
  work: number | null;
  /** True while footage plays, so the light field stops drawing. */
  hold: boolean;
  /** True while files are dragged over the page. */
  lift: boolean;
};
export const scene: Scene = {
  dark: localStorage.getItem("theme") === "dark",
  mood: "overview",
  work: null,
  hold: false,
  lift: false,
};
export function setScene(patch: Partial<Scene>) {
  const changed = (Object.keys(patch) as (keyof Scene)[]).some(
    (k) => scene[k] !== patch[k],
  );
  if (!changed) return;
  Object.assign(scene, patch);
  dispatchEvent(new Event("scene"));
}

export const calm = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;
