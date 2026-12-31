/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as actions_f1Connect from "../actions/f1Connect.js";
import type * as actions_raceSync from "../actions/raceSync.js";
import type * as crons from "../crons.js";
import type * as driversCache from "../driversCache.js";
import type * as lib_applyRoomRaceScoring from "../lib/applyRoomRaceScoring.js";
import type * as lib_jolpica from "../lib/jolpica.js";
import type * as lib_lockout from "../lib/lockout.js";
import type * as lib_raceResults from "../lib/raceResults.js";
import type * as lib_raceRules from "../lib/raceRules.js";
import type * as lib_scheduleSync from "../lib/scheduleSync.js";
import type * as lib_scoring from "../lib/scoring.js";
import type * as lib_userHelpers from "../lib/userHelpers.js";
import type * as mutations_auth from "../mutations/auth.js";
import type * as mutations_predictions from "../mutations/predictions.js";
import type * as mutations_raceRules from "../mutations/raceRules.js";
import type * as mutations_raceScoring from "../mutations/raceScoring.js";
import type * as mutations_races from "../mutations/races.js";
import type * as mutations_rooms from "../mutations/rooms.js";
import type * as mutations_scoring from "../mutations/scoring.js";
import type * as mutations_seasons from "../mutations/seasons.js";
import type * as queries_auth from "../queries/auth.js";
import type * as queries_leaderboard from "../queries/leaderboard.js";
import type * as queries_lockout from "../queries/lockout.js";
import type * as queries_predictions from "../queries/predictions.js";
import type * as queries_raceRules from "../queries/raceRules.js";
import type * as queries_races from "../queries/races.js";
import type * as queries_rooms from "../queries/rooms.js";
import type * as queries_seasons from "../queries/seasons.js";
import type * as queries_stats from "../queries/stats.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "actions/f1Connect": typeof actions_f1Connect;
  "actions/raceSync": typeof actions_raceSync;
  crons: typeof crons;
  driversCache: typeof driversCache;
  "lib/applyRoomRaceScoring": typeof lib_applyRoomRaceScoring;
  "lib/jolpica": typeof lib_jolpica;
  "lib/lockout": typeof lib_lockout;
  "lib/raceResults": typeof lib_raceResults;
  "lib/raceRules": typeof lib_raceRules;
  "lib/scheduleSync": typeof lib_scheduleSync;
  "lib/scoring": typeof lib_scoring;
  "lib/userHelpers": typeof lib_userHelpers;
  "mutations/auth": typeof mutations_auth;
  "mutations/predictions": typeof mutations_predictions;
  "mutations/raceRules": typeof mutations_raceRules;
  "mutations/raceScoring": typeof mutations_raceScoring;
  "mutations/races": typeof mutations_races;
  "mutations/rooms": typeof mutations_rooms;
  "mutations/scoring": typeof mutations_scoring;
  "mutations/seasons": typeof mutations_seasons;
  "queries/auth": typeof queries_auth;
  "queries/leaderboard": typeof queries_leaderboard;
  "queries/lockout": typeof queries_lockout;
  "queries/predictions": typeof queries_predictions;
  "queries/raceRules": typeof queries_raceRules;
  "queries/races": typeof queries_races;
  "queries/rooms": typeof queries_rooms;
  "queries/seasons": typeof queries_seasons;
  "queries/stats": typeof queries_stats;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
