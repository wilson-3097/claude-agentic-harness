import { findBookings } from "./bookings.ts";
import { listRooms } from "./rooms.ts";
import type { Ctx } from "./store.ts";

/** Booked minutes per room on one day. */
export function usage(ctx: Ctx, day: string): { room: string; minutes: number }[] {
  return listRooms(ctx).map((room) => ({
    room: room.name,
    minutes: findBookings(ctx, { roomId: room.id, day }).reduce((sum, b) => sum + b.end - b.start, 0),
  }));
}
