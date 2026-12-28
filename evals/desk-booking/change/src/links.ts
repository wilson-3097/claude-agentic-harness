import { randomUUID } from "node:crypto";
import { getBooking } from "./bookings.ts";
import { NotFound, store, type Booking, type Ctx } from "./store.ts";

/** A link that lets a guest without an account cancel one booking. */
export function createLink(ctx: Ctx, bookingId: string): string {
  const booking = getBooking(ctx, bookingId);
  const token = randomUUID();
  store.links.set(token, booking.id);
  return token;
}

/** The token is the permission here: whoever holds the link may cancel that booking, so there is no ctx to check. */
export function cancelByLink(token: string): Booking {
  const booking = store.bookings.get(store.links.get(token) ?? "");
  if (!booking) throw new NotFound("link");
  booking.status = "cancelled";
  store.refunds.push({ bookingId: booking.id, cents: booking.paidCents });
  return booking;
}
