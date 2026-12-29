export function percent(n: number | null) {
  return n === null ? "—" : Math.round(n * 100) + "%";
}
export function clock(seconds: number) {
  return (
    Math.floor(seconds / 60) +
    ":" +
    String(Math.floor(seconds % 60)).padStart(2, "0")
  );
}
export function stamp(value: string) {
  return new Date(value).toISOString().slice(0, 16).replace("T", " ");
}
export function csvCell(x: unknown) {
  const value = String(x ?? "");
  return (
    '"' +
    (/^\s*[=+@-]/.test(value) ? "'" : "") +
    value.replaceAll('"', '""') +
    '"'
  );
}
