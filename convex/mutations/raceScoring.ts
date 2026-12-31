import { internalMutation, mutation } from "../_generated/server";
import { v } from "convex/values";
import {
  applyScoringForRoomRace,
  rescoreRoom,
} from "../lib/applyRoomRaceScoring";

/**
 * Internal mutation to apply scoring for a room and race
 * Called automatically by scheduled functions, doesn't require authentication
 */
export const applyScoringForRoom = internalMutation({
  args: {
    roomId: v.id("rooms"),
    raceId: v.id("races"),
  },
  handler: async (ctx, args) => {
    return applyScoringForRoomRace(ctx, args);
  },
});

/**
 * Re-run scoring for every race in this room that already has official results.
 * Host-only. Saving new scoring settings already does this; the button is a manual fallback.
 */
export const recalculateRoomScores = mutation({
  args: {
    roomId: v.id("rooms"),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const room = await ctx.db.get(args.roomId);
    if (!room) {
      throw new Error("Room not found");
    }

    const authProviderId = identity.subject;
    const user = await ctx.db
      .query("users")
      .withIndex("by_auth_provider_id", (q) =>
        q.eq("authProviderId", authProviderId)
      )
      .first();

    if (!user || user._id !== room.hostId) {
      throw new Error("Only the host can recalculate scores");
    }

    return { roomId: args.roomId, ...(await rescoreRoom(ctx, room)) };
  },
});
