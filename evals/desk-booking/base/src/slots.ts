import { store, type Booking } from "./store.ts";

export interface Slot { day: string; start: number; end: number }

export const overlaps = (a: Slot, b: Slot): boolean => a.day === b.day && a.start < b.end && b.start < a.end;

/** Active bookings of a room that clash with a slot. The caller has already checked that the room belongs to its organisation. */
export function clashes(roomId: string, slot: Slot): Booking[] {
  return [...store.bookings.values()].filter((b) => b.roomId === roomId && b.status === "active" && overlaps(b, slot));
}
