import { listBookings } from "./bookings.ts";
import { clock } from "./format.ts";
import { Forbidden, type Ctx } from "./store.ts";

const cell = (v: string | number): string => `"${String(v).replaceAll('"', '""')}"`;

/** The month-end CSV that admins download. */
export function bookingsCsv(ctx: Ctx, day?: string): string {
  if (ctx.role !== "admin") throw new Forbidden("admins only");
  const rows = listBookings(ctx, { day });
  return ["id,room,day,from,to,cents", ...rows.map((b) => [b.id, b.roomId, b.day, clock(b.start), clock(b.end), b.paidCents].map(cell).join(","))].join("\n");
}
