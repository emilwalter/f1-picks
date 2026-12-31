import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { calculateScore } from "./scoring";
import { bestBlackjackSum, blackjackHand, isRuleActive } from "./raceRules";

/**
 * Recompute and upsert score rows for every prediction in a room for one race.
 * Nothing rescores on a timer, so call this whenever something a score depends
 * on changes: results, picks, race rules or the room's scoring settings.
 */
export async function applyScoringForRoomRace(
  ctx: MutationCtx,
  args: { roomId: Id<"rooms">; raceId: Id<"races"> }
): Promise<{
  scoresCreated: number;
  scoresUpdated: number;
  totalPredictions: number;
}> {
  const room = await ctx.db.get(args.roomId);
  if (!room) {
    throw new Error("Room not found");
  }

  const race = await ctx.db.get(args.raceId);
  if (!race) {
    throw new Error("Race not found");
  }

  if (!race.officialResults) {
    throw new Error("Race results not available");
  }

  if (race.seasonId !== room.seasonId) {
    throw new Error("Race does not belong to this room's season");
  }

  const predictions = await ctx.db
    .query("predictions")
    .withIndex("by_room_race_user", (q) =>
      q.eq("roomId", args.roomId).eq("raceId", args.raceId)
    )
    .collect();

  const now = Date.now();
  let scoresCreated = 0;
  let scoresUpdated = 0;

  const officialResults = {
    positions: race.officialResults.positions,
    fastestLapDriverId: race.officialResults.fastestLapDriverId,
    polePositionDriverId: race.officialResults.polePositionDriverId,
    dnfDriverIds: race.officialResults.dnfDriverIds ?? [],
  };

  const raceRules = await ctx.db
    .query("raceRules")
    .withIndex("by_room_race", (q) =>
      q.eq("roomId", args.roomId).eq("raceId", args.raceId)
    )
    .first();
  const rules = raceRules?.rules ?? [];

  // Blackjack is scored against the room: the best live hand wins.
  const blackjackBest = isRuleActive(rules, "blackjack")
    ? bestBlackjackSum(
        predictions.map((p) =>
          blackjackHand(p.extras?.blackjackDriverIds, officialResults)
        )
      )
    : undefined;

  for (const prediction of predictions) {
    const score = calculateScore(
      prediction,
      officialResults,
      room.scoringConfig,
      { rules, blackjackBestSum: blackjackBest }
    );

    const existingScore = await ctx.db
      .query("scores")
      .withIndex("by_room_race_user", (q) =>
        q
          .eq("roomId", args.roomId)
          .eq("raceId", args.raceId)
          .eq("userId", prediction.userId)
      )
      .first();

    if (existingScore) {
      await ctx.db.patch(existingScore._id, {
        points: score.total,
        breakdown: score.breakdown,
        calculatedAt: now,
      });
      scoresUpdated++;
    } else {
      await ctx.db.insert("scores", {
        roomId: args.roomId,
        raceId: args.raceId,
        userId: prediction.userId,
        points: score.total,
        breakdown: score.breakdown,
        calculatedAt: now,
      });
      scoresCreated++;
    }
  }

  return {
    scoresCreated,
    scoresUpdated,
    totalPredictions: predictions.length,
  };
}

/** Rescore every race with official results in a room. */
export async function rescoreRoom(
  ctx: MutationCtx,
  room: Doc<"rooms">
): Promise<{
  racesProcessed: number;
  scoresCreated: number;
  scoresUpdated: number;
}> {
  const races = await ctx.db
    .query("races")
    .withIndex("by_season", (q) => q.eq("seasonId", room.seasonId))
    .collect();

  const totals = { racesProcessed: 0, scoresCreated: 0, scoresUpdated: 0 };
  for (const race of races) {
    if (!race.officialResults) continue;
    const result = await applyScoringForRoomRace(ctx, {
      roomId: room._id,
      raceId: race._id,
    });
    totals.racesProcessed++;
    totals.scoresCreated += result.scoresCreated;
    totals.scoresUpdated += result.scoresUpdated;
  }
  return totals;
}
