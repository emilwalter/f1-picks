import { mutation } from "../_generated/server";
import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { ensureUser } from "../lib/userHelpers";
import { isLocked } from "../lib/lockout";
import { applyScoringForRoomRace } from "../lib/applyRoomRaceScoring";
import {
  BLACKJACK_PICKS,
  predictionExtrasValidator,
  type PredictionExtras,
} from "../lib/raceRules";

/** Reject extras that could never score instead of silently storing them. */
function validateExtras(extras: PredictionExtras | undefined) {
  if (!extras) return;
  const dd = extras.doubleDownPosition;
  if (dd !== undefined && (!Number.isInteger(dd) || dd < 1 || dd > 10)) {
    throw new Error("Double Down must be one of your top 10 picks");
  }
  const bj = extras.blackjackDriverIds;
  if (
    bj !== undefined &&
    bj.length > 0 &&
    (bj.length !== BLACKJACK_PICKS || new Set(bj).size !== BLACKJACK_PICKS)
  ) {
    throw new Error("Blackjack needs three different drivers");
  }
}

/**
 * Submit a prediction for a specific race within a room
 */
export const submitPrediction = mutation({
  args: {
    roomId: v.id("rooms"),
    raceId: v.id("races"),
    prediction: v.object({
      predictedPositions: v.array(
        v.object({
          position: v.number(),
          driverNumber: v.number(),
        })
      ),
      fastestLapDriverId: v.optional(v.number()),
      polePositionDriverId: v.optional(v.number()),
      dnfDriverIds: v.array(v.number()),
      extras: v.optional(predictionExtrasValidator),
    }),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }

    // Ensure user exists in Convex (for relationships)
    const userId = await ensureUser(ctx);
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("Failed to get user");
    }

    // Verify room exists and is open
    const room = await ctx.db.get(args.roomId);
    if (!room) {
      throw new Error("Room not found");
    }

    if (room.status !== "open") {
      throw new Error("Room is not accepting predictions");
    }

    // Verify race exists and belongs to the room's season
    const race = await ctx.db.get(args.raceId);
    if (!race) {
      throw new Error("Race not found");
    }

    // Verify race belongs to the room's season
    if (race.seasonId !== room.seasonId) {
      throw new Error("Race does not belong to this room's season");
    }

    // Check if predictions are locked for this race
    if (isLocked(room, race)) {
      throw new Error("Prediction lockout time has passed for this race");
    }

    validateExtras(args.prediction.extras);

    // Check if user is a participant
    const participant = await ctx.db
      .query("roomParticipants")
      .withIndex("by_room_user", (q) =>
        q.eq("roomId", args.roomId).eq("userId", user._id)
      )
      .first();

    if (!participant) {
      throw new Error("You must join the room before submitting a prediction");
    }

    // Check if prediction already exists for this race
    const existingPrediction = await ctx.db
      .query("predictions")
      .withIndex("by_room_race_user", (q) =>
        q
          .eq("roomId", args.roomId)
          .eq("raceId", args.raceId)
          .eq("userId", user._id)
      )
      .first();

    const now = Date.now();
    let predictionId: Id<"predictions">;

    if (existingPrediction) {
      // Update existing prediction
      await ctx.db.patch(existingPrediction._id, {
        predictedPositions: args.prediction.predictedPositions,
        fastestLapDriverId: args.prediction.fastestLapDriverId,
        polePositionDriverId: args.prediction.polePositionDriverId,
        dnfDriverIds: args.prediction.dnfDriverIds,
        extras: args.prediction.extras,
        updatedAt: now,
      });
      predictionId = existingPrediction._id;
    } else {
      // Create new prediction
      predictionId = await ctx.db.insert("predictions", {
        roomId: args.roomId,
        raceId: args.raceId,
        userId: user._id,
        predictedPositions: args.prediction.predictedPositions,
        fastestLapDriverId: args.prediction.fastestLapDriverId,
        polePositionDriverId: args.prediction.polePositionDriverId,
        dnfDriverIds: args.prediction.dnfDriverIds,
        extras: args.prediction.extras,
        submittedAt: now,
        updatedAt: now,
      });
    }

    // Only reachable during a host unlock window after results synced.
    if (race.officialResults) {
      await applyScoringForRoomRace(ctx, {
        roomId: args.roomId,
        raceId: args.raceId,
      });
    }
    return predictionId;
  },
});

/**
 * Update an existing prediction
 */
export const updatePrediction = mutation({
  args: {
    predictionId: v.id("predictions"),
    prediction: v.object({
      predictedPositions: v.array(
        v.object({
          position: v.number(),
          driverNumber: v.number(),
        })
      ),
      fastestLapDriverId: v.optional(v.number()),
      polePositionDriverId: v.optional(v.number()),
      dnfDriverIds: v.array(v.number()),
      extras: v.optional(predictionExtrasValidator),
    }),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }

    // Get user from Clerk identity
    const authProviderId = identity.subject;
    const user = await ctx.db
      .query("users")
      .withIndex("by_auth_provider_id", (q) =>
        q.eq("authProviderId", authProviderId)
      )
      .first();

    if (!user) {
      throw new Error("User not found. Please join a room first.");
    }

    // Get prediction
    const prediction = await ctx.db.get(args.predictionId);
    if (!prediction) {
      throw new Error("Prediction not found");
    }

    // Verify user owns this prediction
    if (prediction.userId !== user._id) {
      throw new Error("You can only update your own predictions");
    }

    // Verify room is still open
    const room = await ctx.db.get(prediction.roomId);
    if (!room) {
      throw new Error("Room not found");
    }

    if (room.status !== "open") {
      throw new Error("Room is not accepting prediction updates");
    }

    // Get race to check lockout times
    const race = await ctx.db.get(prediction.raceId);
    if (!race) {
      throw new Error("Race not found");
    }

    // Check if predictions are locked for this race
    if (isLocked(room, race)) {
      throw new Error("Prediction lockout time has passed for this race");
    }

    validateExtras(args.prediction.extras);

    // Update prediction
    await ctx.db.patch(args.predictionId, {
      predictedPositions: args.prediction.predictedPositions,
      fastestLapDriverId: args.prediction.fastestLapDriverId,
      polePositionDriverId: args.prediction.polePositionDriverId,
      dnfDriverIds: args.prediction.dnfDriverIds,
      extras: args.prediction.extras,
      updatedAt: Date.now(),
    });

    // Only reachable during a host unlock window after results synced.
    if (race.officialResults) {
      await applyScoringForRoomRace(ctx, {
        roomId: prediction.roomId,
        raceId: prediction.raceId,
      });
    }

    return args.predictionId;
  },
});
