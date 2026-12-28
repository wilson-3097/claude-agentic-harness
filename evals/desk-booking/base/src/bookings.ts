import { Conflict, Forbidden, NotFound, newId, store, type Booking, type Ctx } from "./store.ts";
import { getRoom } from "./rooms.ts";
import { clashes, type Slot } from "./slots.ts";
import { priceOf } from "./pricing.ts";

export function createBooking(ctx: Ctx, roomId: string, slot: Slot): Booking {
  const room = getRoom(ctx, roomId);
  if (slot.end <= slot.start) throw new Conflict("a booking must end after it starts");
  if (clashes(roomId, slot).length) throw new Conflict("the room is taken");
  const booking: Booking = { id: newId("b"), orgId: ctx.orgId, roomId, userId: ctx.userId, ...slot, paidCents: priceOf(room, slot.start, slot.end), status: "active" };
  store.bookings.set(booking.id, booking);
  return booking;
}

export function getBooking(ctx: Ctx, id: string): Booking {
  const booking = store.bookings.get(id);
  if (!booking || booking.orgId !== ctx.orgId) throw new NotFound("booking");
  if (booking.userId !== ctx.userId && ctx.role !== "admin") throw new Forbidden("not your booking");
  return booking;
}

export function listBookings(ctx: Ctx, filter: { roomId?: string; day?: string } = {}): Booking[] {
  return [...store.bookings.values()]
    .filter((b) => b.orgId === ctx.orgId && b.status === "active")
    .filter((b) => (!filter.roomId || b.roomId === filter.roomId) && (!filter.day || b.day === filter.day))
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
}

export function cancelBooking(ctx: Ctx, id: string): Booking {
  const booking = getBooking(ctx, id);
  if (booking.status === "cancelled") throw new Conflict("already cancelled");
  booking.status = "cancelled";
  store.refunds.push({ bookingId: booking.id, cents: booking.paidCents });
  return booking;
}
