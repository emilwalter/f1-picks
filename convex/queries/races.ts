import { internalQuery, query, type QueryCtx } from "../_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";

async function raceWithSeasonYear(
  ctx: QueryCtx,
  race: Doc<"races">
): Promise<Doc<"races"> & { seasonYear: number }> {
  const season = await ctx.db.get(race.seasonId);
  return { ...race, seasonYear: season?.year ?? 0 };
}

/** True when we have at least one classified finisher (excludes legacy empty officialResults). */
function hasOfficialStandings(race: Doc<"races">): boolean {
  const p = race.officialResults?.positions;
  return Array.isArray(p) && p.length > 0;
}

/**
 * Get upcoming races (races with date >= current time)
 * Ordered by date ascending
 */
export const getUpcomingRaces = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const races = await ctx.db
      .query("races")
      .withIndex("by_date", (q) => q.gte("date", now))
      .order("asc")
      .collect();

    // Apply limit if provided
    const slice = args.limit ? races.slice(0, args.limit) : races;
    return await Promise.all(slice.map((r) => raceWithSeasonYear(ctx, r)));
  },
});

/**
 * Get a race by ID
 */
export const getRaceById = query({
  args: {
    raceId: v.id("races"),
  },
  handler: async (ctx, args) => {
    const race = await ctx.db.get(args.raceId);
    if (!race) return null;
    return await raceWithSeasonYear(ctx, race);
  },
});

/**
 * Get races for a specific season
 */
export const getRacesBySeason = query({
  args: {
    seasonId: v.id("seasons"),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("races")
      .withIndex("by_season", (q) => q.eq("seasonId", args.seasonId))
      .order("asc")
      .collect();
  },
});

/**
 * Get the current season
 */
export const getCurrentSeason = query({
  args: {},
  handler: async (ctx) => {
    const now = new Date();
    const currentYear = now.getFullYear();

    const season = await ctx.db
      .query("seasons")
      .withIndex("by_year", (q) => q.eq("year", currentYear))
      .first();

    return season;
  },
});

/**
 * How long after a race the crons keep fetching its results. Races before
 * Mexico 2026 store f1api.dev's driver numbers, which differ from Jolpica's,
 * so old races must never be fetched again.
 */
const RESULTS_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Races that started within RESULTS_WINDOW_MS, for the results crons. */
export const getRecentlyFinishedRaces = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const races = await ctx.db
      .query("races")
      .withIndex("by_date", (q) =>
        q.gte("date", now - RESULTS_WINDOW_MS).lt("date", now)
      )
      .collect();

    // Cancelled races will never have results.
    return races
      .filter((race) => race.status !== "cancelled")
      .map((race) => ({
        _id: race._id,
        name: race.name,
        date: race.date,
        hasResults: hasOfficialStandings(race),
      }));
  },
});

/**
 * Past races for a season that have synced official results (for results index UI).
 * Newest first by race date.
 */
export const getSeasonRacesWithOfficialResults = query({
  args: {
    seasonId: v.id("seasons"),
  },
  handler: async (ctx, args) => {
    const races = await ctx.db
      .query("races")
      .withIndex("by_season", (q) => q.eq("seasonId", args.seasonId))
      .collect();

    return races
      .filter((r) => hasOfficialStandings(r))
      .sort((a, b) => b.date - a.date);
  },
});

/**
 * Most recent completed race with official results across the user's active rooms.
 * One dashboard row: picks globally latest by date among all rooms the user is in.
 */
export const getDashboardLatestCompletedRace = query({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const participants = await ctx.db
      .query("roomParticipants")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();

    const rooms = await Promise.all(
      participants.map((p) => ctx.db.get(p.roomId))
    );

    const activeRooms = rooms.filter(
      (room): room is Doc<"rooms"> => !!room && room.status === "open"
    );

    let best: {
      date: number;
      roomId: Id<"rooms">;
      roomName: string | undefined;
      race: Doc<"races">;
    } | null = null;

    for (const room of activeRooms) {
      const races = await ctx.db
        .query("races")
        .withIndex("by_season", (q) => q.eq("seasonId", room.seasonId))
        .collect();

      for (const race of races) {
        if (!hasOfficialStandings(race)) continue;
        if (!best || race.date > best.date) {
          best = {
            date: race.date,
            roomId: room._id,
            roomName: room.name,
            race,
          };
        }
      }
    }

    if (!best) return null;

    const season = await ctx.db.get(best.race.seasonId);

    return {
      roomId: best.roomId,
      roomName: best.roomName ?? null,
      raceId: best.race._id,
      raceName: best.race.name,
      circuit: best.race.circuit,
      date: best.race.date,
      round: best.race.round,
      seasonYear: season?.year ?? 0,
    };
  },
});
