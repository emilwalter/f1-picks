"use node";

import { action, internalAction } from "../_generated/server";
import { v } from "convex/values";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";

/**
 * Sync race results and apply scoring for all rooms
 * This is called automatically by scheduled functions or manually by hosts
 */
export const syncRaceResultsAndScore = action({
  args: {
    raceId: v.id("races"),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    message: string;
    raceId: Id<"races">;
    roomsProcessed?: number;
    roomsScored?: number;
    errors?: string[];
  }> => {
    // Get the race first to check if results already exist
    let race: Doc<"races"> | null = await ctx.runQuery(
      api.queries.races.getRaceById,
      {
        raceId: args.raceId,
      }
    );

    if (!race) {
      return {
        success: false,
        message: "Race not found",
        raceId: args.raceId,
      };
    }

    // Check if race has actually completed
    const now = Date.now();

    // Pull from API when we have no results, or stored results are unusable (e.g. legacy bug:
    // f1api.dev sent position/grid as strings → empty positions[] while officialResults was still set).
    // Otherwise "Re-sync" would never refetch and scoring would stay at 0 with bogus DNF penalties.
    const stored = race.officialResults;
    const needsApiSync =
      !stored ||
      !Array.isArray(stored.positions) ||
      stored.positions.length === 0;

    if (needsApiSync) {
      // Only try to sync if race has completed (race date has passed)
      // The direct race endpoint should have results available immediately after race finishes
      if (now < race.date) {
        return {
          success: false,
          message: `Race has not started yet. Race date: ${new Date(race.date).toISOString()}`,
          raceId: args.raceId,
        };
      }

      try {
        const syncResult = await ctx.runAction(
          internal.actions.f1Connect.updateRaceResultsFromF1Connect,
          {
            raceId: args.raceId,
          }
        );

        if (!syncResult.resultsUpdated) {
          return {
            success: false,
            message: "Failed to sync race results",
            raceId: args.raceId,
          };
        }

        // Re-fetch race to get updated results
        race = await ctx.runQuery(api.queries.races.getRaceById, {
          raceId: args.raceId,
        });
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        return {
          success: false,
          message: `Failed to sync results: ${errorMessage}`,
          raceId: args.raceId,
        };
      }
    }

    if (!race || !race.officialResults) {
      return {
        success: false,
        message: "Race results not available",
        raceId: args.raceId,
      };
    }

    // Find all rooms that have this race in their season
    const season = await ctx.runQuery(api.queries.seasons.getSeasonById, {
      seasonId: race.seasonId,
    });

    if (!season) {
      return {
        success: false,
        message: "Season not found",
        raceId: args.raceId,
      };
    }

    // Get all rooms for this season
    const rooms = await ctx.runQuery(api.queries.rooms.getRoomsBySeason, {
      seasonId: race.seasonId,
    });

    const results = {
      raceId: args.raceId,
      roomsProcessed: 0,
      roomsScored: 0,
      errors: [] as string[],
    };

    // Apply scoring for each room (always recalculate — no skip).
    // Skipping when "every predictor already has a score" was wrong after we fixed officialResults:
    // stale rows from the empty-positions bug still counted, so re-sync never rewrote scores and
    // the race leaderboard stayed at 0 while standings showed the real grid.
    for (const room of rooms) {
      try {
        await ctx.runMutation(
          internal.mutations.raceScoring.applyScoringForRoom,
          {
            roomId: room._id,
            raceId: args.raceId,
          }
        );

        results.roomsScored++;
        results.roomsProcessed++;
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        results.errors.push(`Room ${room._id}: ${errorMessage}`);
        results.roomsProcessed++;
      }
    }

    return {
      success: true,
      message: `Synced results and scored ${results.roomsScored} rooms`,
      ...results,
    };
  },
});

/**
 * Cron entry point (see crons.js). Fetches and scores races that finished in
 * the last week and have no results yet. An older race that is still missing
 * results needs a manual sync from the room.
 */
export const syncCompletedRaces = internalAction({
  args: {},
  handler: async (ctx) => {
    const races = await ctx.runQuery(
      internal.queries.races.getRecentlyFinishedRaces,
      {}
    );

    let racesSynced = 0;
    const errors: string[] = [];

    for (const race of races) {
      if (race.hasResults) continue;
      // Wait until 3h after the start (about 2h of racing plus 1h for the
      // results to be published).
      if (Date.now() < race.date + 3 * 60 * 60 * 1000) continue;

      try {
        const result = await ctx.runAction(
          api.actions.raceSync.syncRaceResultsAndScore,
          { raceId: race._id }
        );
        if (result.success) racesSynced++;
        else errors.push(`${race.name}: ${result.message}`);
      } catch (error) {
        errors.push(`${race.name}: ${errorText(error)}`);
      }
    }

    if (errors.length > 0) console.warn("Results sync:", errors.join("; "));
    return { racesSynced, errors };
  },
});

/**
 * Cron entry point (see crons.js). Fetches results again for a week after
 * each race. updateRaceResults rescores the rooms if anything changed.
 */
export const recheckRecentResults = internalAction({
  args: {},
  handler: async (ctx) => {
    const races = await ctx.runQuery(
      internal.queries.races.getRecentlyFinishedRaces,
      {}
    );

    let racesChanged = 0;
    const errors: string[] = [];

    for (const race of races) {
      if (!race.hasResults) continue;

      try {
        const result = await ctx.runAction(
          internal.actions.f1Connect.updateRaceResultsFromF1Connect,
          { raceId: race._id }
        );
        if (result.resultsChanged) {
          racesChanged++;
          console.log(`Results changed for ${race.name}, scores updated`);
        }
      } catch (error) {
        errors.push(`${race.name}: ${errorText(error)}`);
      }
    }

    if (errors.length > 0) console.warn("Results recheck:", errors.join("; "));
    return { racesChanged, errors };
  },
});

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}
