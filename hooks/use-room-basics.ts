"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

/**
 * A room with its season and participants. Cheap to load: add only the other
 * queries a page needs, since Convex bills for every document a query reads.
 */
export function useRoomBasics(roomId: Id<"rooms">) {
  const room = useQuery(api.queries.rooms.getRoom, { roomId });
  const participants = useQuery(api.queries.rooms.getRoomParticipants, {
    roomId,
  });
  const season = useQuery(
    api.queries.seasons.getSeasonById,
    room ? { seasonId: room.seasonId } : "skip"
  );

  return {
    room,
    season,
    participants,
    isLoading:
      room === undefined ||
      participants === undefined ||
      (room !== null && season === undefined),
  };
}
