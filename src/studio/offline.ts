/** True only in the downloadable, self-contained file:// edition. */
export function isStandaloneOffline(): boolean {
  return typeof window !== "undefined" && window.location.protocol === "file:";
}
