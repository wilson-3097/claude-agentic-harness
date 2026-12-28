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

export interface Filter { roomId?: string; day?: string }
export interface Page { items: Booking[]; total: number; page: number }
export const PAGE_SIZE = 20;

/** Every active booking of the organisation that fits the filter, in time order. */
export function findBookings(ctx: Ctx, filter: Filter = {}): Booking[] {
  return [...store.bookings.values()]
    .filter((b) => b.orgId === ctx.orgId && b.status === "active")
    .filter((b) => (!filter.roomId || b.roomId === filter.roomId) && (!filter.day || b.day === filter.day))
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
}

/** One page of findBookings, for the booking screen. The router has already made `page` a whole number from 1. */
export function listBookings(ctx: Ctx, filter: Filter = {}, page = 1): Page {
  const items = findBookings(ctx, filter).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return { items, total: items.length, page };
}

/** Moves a booking to another room at the same time. Only between rooms with the same price, so nothing has to be paid back. */
export function moveBooking(ctx: Ctx, id: string, roomId: string): Booking {
  const booking = getBooking(ctx, id);
  if (booking.status === "cancelled") throw new Conflict("already cancelled");
  const to = store.rooms.get(roomId);
  if (!to) throw new NotFound("room");
  if (to.centsPerHour !== getRoom(ctx, booking.roomId).centsPerHour) throw new Conflict("the rooms have different prices");
  if (clashes(roomId, booking).length) throw new Conflict("the room is taken");
  booking.roomId = roomId;
  return booking;
}

export function cancelBooking(ctx: Ctx, id: string): Booking {
  const booking = getBooking(ctx, id);
  if (booking.status === "cancelled") throw new Conflict("already cancelled");
  booking.status = "cancelled";
  store.refunds.push({ bookingId: booking.id, cents: booking.paidCents });
  return booking;
}
