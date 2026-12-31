import { describe, expect, it } from "vitest";
import {
  sameOfficialResults,
  type StoredResults,
} from "../convex/lib/raceResults";

const results: StoredResults = {
  positions: [
    { position: 1, driverNumber: 12, points: 25 },
    { position: 2, driverNumber: 1, points: 18 },
  ],
  fastestLapDriverId: 12,
  polePositionDriverId: 63,
  dnfDriverIds: [44, 16],
};

describe("sameOfficialResults", () => {
  it("ignores list order and absent optional fields", () => {
    expect(
      sameOfficialResults(results, {
        ...results,
        positions: [...results.positions].reverse(),
        dnfDriverIds: [16, 44],
      })
    ).toBe(true);
    expect(
      sameOfficialResults(
        { positions: [] },
        { positions: [], fastestLapDriverId: undefined, dnfDriverIds: [] }
      )
    ).toBe(true);
  });

  it("sees a penalty that swaps two drivers", () => {
    expect(
      sameOfficialResults(results, {
        ...results,
        positions: [
          { position: 1, driverNumber: 1, points: 25 },
          { position: 2, driverNumber: 12, points: 18 },
        ],
      })
    ).toBe(false);
  });

  it("sees changes to pole, fastest lap, DNFs and first results", () => {
    expect(
      sameOfficialResults(results, { ...results, polePositionDriverId: 1 })
    ).toBe(false);
    expect(
      sameOfficialResults(results, { ...results, fastestLapDriverId: 1 })
    ).toBe(false);
    expect(
      sameOfficialResults(results, { ...results, dnfDriverIds: [44] })
    ).toBe(false);
    expect(sameOfficialResults(undefined, results)).toBe(false);
  });
});
