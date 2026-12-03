/** Gameplay coordinates use one-meter blocks; render units are scaled separately. */
export function formatHeight(meters: number): string {
  return `${Math.floor(Math.max(0, meters))}\u00a0m`;
}
