import { internalMutation, mutation } from "../_generated/server";
import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { applyScoringForRoomRace } from "../lib/applyRoomRaceScoring";
import { sameOfficialResults } from "../lib/raceResults";

const sessionTimesValidator = v.object({
  fp1: v.optional(v.object({ start: v.number(), end: v.number() })),
  fp2: v.optional(v.object({ start: v.number(), end: v.number() })),
  fp3: v.optional(v.object({ start: v.number(), end: v.number() })),
  qualifying: v.optional(v.object({ start: v.number(), end: v.number() })),
  race: v.optional(v.object({ start: v.number(), end: v.number() })),
});

/**
 * Create a new race
 */
export const createRace = internalMutation({
  args: {
    seasonId: v.id("seasons"),
    round: v.number(),
    apiRaceId: v.optional(v.string()),
    name: v.string(),
    date: v.number(),
    circuit: v.string(),
    location: v.string(),
    country: v.string(),
    sessionTimes: v.optional(sessionTimesValidator),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("races", {
      seasonId: args.seasonId,
      round: args.round,
      apiRaceId: args.apiRaceId,
      name: args.name,
      date: args.date,
      circuit: args.circuit,
      location: args.location,
      country: args.country,
      sessionTimes: args.sessionTimes,
      createdAt: now,
      updatedAt: now,
    });
  },
});

/**
 * Patch schedule metadata on an existing race from the upstream calendar.
 *
 * The season sync used to be insert-only, so when f1api.dev changed a race
 * (renumbered rounds, moved a date, added a title sponsor) our row went stale
 * forever. Only the fields passed here are written, so callers send just the
 * drift they detected.
 */
export const updateRaceFromSchedule = internalMutation({
  args: {
    raceId: v.id("races"),
    apiRaceId: v.optional(v.string()),
    name: v.optional(v.string()),
    date: v.optional(v.number()),
    circuit: v.optional(v.string()),
    location: v.optional(v.string()),
    country: v.optional(v.string()),
    sessionTimes: v.optional(sessionTimesValidator),
  },
  handler: async (ctx, args) => {
    const { raceId, ...fields } = args;
    const patch = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined)
    );

    if (Object.keys(patch).length === 0) {
      return raceId;
    }

    await ctx.db.patch(raceId, { ...patch, updatedAt: Date.now() });
    return raceId;
  },
});

/**
 * Mark a race as cancelled or reinstate it. Host-only: caller must be the host
 * of the room specified by roomId (which also validates the race belongs to
 * the same season).
 */
export const setRaceStatus = mutation({
  args: {
    roomId: v.id("rooms"),
    raceId: v.id("races"),
    status: v.union(v.literal("scheduled"), v.literal("cancelled")),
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
      throw new Error("Only the host can cancel or reinstate races");
    }

    const race = await ctx.db.get(args.raceId);
    if (!race) {
      throw new Error("Race not found");
    }
    if (race.seasonId !== room.seasonId) {
      throw new Error("Race does not belong to this room's season");
    }

    await ctx.db.patch(args.raceId, {
      status: args.status,
      statusSource: "host",
      updatedAt: Date.now(),
    });
    return args.raceId;
  },
});

/**
 * Apply the calendar sync's decisions: cancel a race that dropped off
 * f1api.dev, reinstate one that came back, and track how long a race has
 * been missing. Internal so clients can't cancel races through it.
 */
export const updateScheduleState = internalMutation({
  args: {
    raceId: v.id("races"),
    status: v.optional(v.union(v.literal("scheduled"), v.literal("cancelled"))),
    /** A timestamp starts the grace period; null clears it. */
    missingFromScheduleSince: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const patch: Partial<Doc<"races">> = { updatedAt: Date.now() };
    if (args.status !== undefined) {
      patch.status = args.status;
      patch.statusSource = "schedule";
    }
    if (args.missingFromScheduleSince !== undefined) {
      // Patching a field to undefined removes it from the document.
      patch.missingFromScheduleSince =
        args.missingFromScheduleSince ?? undefined;
    }
    await ctx.db.patch(args.raceId, patch);
    return args.raceId;
  },
});

/**
 * Store official results and rescore every room in the season, in one
 * transaction. Does nothing when the results are the ones we already have.
 * Returns whether they changed.
 */
export const updateRaceResults = internalMutation({
  args: {
    raceId: v.id("races"),
    officialResults: v.object({
      positions: v.array(
        v.object({
          position: v.number(),
          driverNumber: v.number(),
          points: v.number(),
        })
      ),
      fastestLapDriverId: v.optional(v.number()),
      polePositionDriverId: v.optional(v.number()),
      dnfDriverIds: v.array(v.number()),
    }),
  },
  handler: async (ctx, args) => {
    const race = await ctx.db.get(args.raceId);
    if (!race) {
      throw new Error("Race not found");
    }
    if (sameOfficialResults(race.officialResults, args.officialResults)) {
      return false;
    }

    await ctx.db.patch(args.raceId, {
      officialResults: args.officialResults,
      updatedAt: Date.now(),
    });

    const rooms = await ctx.db
      .query("rooms")
      .withIndex("by_season", (q) => q.eq("seasonId", race.seasonId))
      .collect();
    for (const room of rooms) {
      await applyScoringForRoomRace(ctx, {
        roomId: room._id,
        raceId: args.raceId,
      });
    }
    return true;
  },
});
