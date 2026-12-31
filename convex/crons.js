import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

/*
 * These run all year on Convex's free plan (1 GB of database I/O a month), so
 * keep the work per run small. Scores are only rewritten when something they
 * depend on changes, never on a timer.
 */
const crons = cronJobs();

// Fetch results for races that just finished. Reads nothing between races.
crons.interval(
  "syncCompletedRaces",
  {
    minutes: 60, // Run every 60 minutes (hourly)
  },
  internal.actions.raceSync.syncCompletedRaces
);

// Pick up stewards' penalties that land after the results were first stored.
crons.interval(
  "recheckRecentResults",
  { hours: 24 },
  internal.actions.raceSync.recheckRecentResults
);

// Keep the current season in step with Jolpica: races it adds, moves or
// drops mid-season, and session times it publishes late. Every 6 hours is
// enough to pick up a new race well before its weekend.
crons.interval(
  "syncSeasonSchedule",
  { hours: 6 },
  internal.actions.f1Connect.syncCurrentSeasonSchedule
);

export default crons;
