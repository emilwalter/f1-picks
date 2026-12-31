"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useRoomBasics } from "@/hooks/use-room-basics";

/**
 * Everything the room overview page shows, including every race in the season
 * and all of the user's picks. Other pages should use useRoomBasics.
 */
export function useRoom(roomId: Id<"rooms">) {
  const { room, season, participants, isLoading } = useRoomBasics(roomId);
  const leaderboard = useQuery(api.queries.leaderboard.getRoomLeaderboard, {
    roomId,
  });
  const currentUser = useQuery(api.queries.auth.getCurrentUser);

  const races = useQuery(
    api.queries.races.getRacesBySeason,
    room ? { seasonId: room.seasonId } : "skip"
  );

  const userPredictions = useQuery(
    api.queries.predictions.getUserRoomPredictions,
    currentUser && room ? { roomId, userId: currentUser._id } : "skip"
  );

  return {
    room,
    season,
    races,
    participants,
    leaderboard,
    currentUser,
    userPredictions,
    isLoading:
      isLoading ||
      leaderboard === undefined ||
      currentUser === undefined ||
      races === undefined,
  };
}
