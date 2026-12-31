/** Official results as stored on a race. Pure, so it can be tested. */
export interface StoredResults {
  positions: { position: number; driverNumber: number; points: number }[];
  fastestLapDriverId?: number;
  polePositionDriverId?: number;
  dnfDriverIds?: number[];
}

/** Whether two sets of results are equal, ignoring the order of the lists. */
export function sameOfficialResults(
  a: StoredResults | undefined,
  b: StoredResults | undefined
): boolean {
  if (!a || !b) return a === b;
  return key(a) === key(b);
}

function key(results: StoredResults): string {
  return JSON.stringify([
    results.positions
      .map((p) => [p.position, p.driverNumber, p.points])
      .sort((x, y) => x[0] - y[0]),
    results.fastestLapDriverId ?? null,
    results.polePositionDriverId ?? null,
    [...(results.dnfDriverIds ?? [])].sort((x, y) => x - y),
  ]);
}
