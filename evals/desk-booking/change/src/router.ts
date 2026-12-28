import * as bookings from "./bookings.ts";
import { bookingsCsv } from "./export.ts";
import { cancelByLink, createLink } from "./links.ts";
import { usage } from "./report.ts";
import { listRooms } from "./rooms.ts";
import { Conflict, Forbidden, NotFound, type Ctx } from "./store.ts";

export interface Req { ctx: Ctx; params: Record<string, string>; query: Record<string, string | undefined>; body: Record<string, unknown> }
type Handler = (req: Req) => unknown;

const pageOf = (v: string | undefined): number => Math.max(1, Math.floor(Number(v)) || 1);
const slotOf = (b: Record<string, unknown>) => ({ day: String(b.day), start: Number(b.start), end: Number(b.end) });

export const routes: Record<string, Handler> = {
  "GET /rooms": ({ ctx }) => listRooms(ctx),
  "GET /bookings": ({ ctx, query }) => bookings.listBookings(ctx, { roomId: query.roomId, day: query.day }, pageOf(query.page)),
  "POST /bookings": ({ ctx, body }) => bookings.createBooking(ctx, String(body.roomId), slotOf(body)),
  "POST /bookings/:id/cancel": ({ ctx, params }) => bookings.cancelBooking(ctx, params.id!),
  "POST /bookings/:id/move": ({ ctx, params, body }) => bookings.moveBooking(ctx, params.id!, String(body.roomId)),
  "POST /bookings/:id/link": ({ ctx, params }) => ({ token: createLink(ctx, params.id!) }),
  "POST /links/:token/cancel": ({ params }) => ({ status: cancelByLink(params.token!).status }), // for guests, no sign-in
  "GET /report": ({ ctx, query }) => usage(ctx, String(query.day)),
  "GET /export": ({ ctx, query }) => bookingsCsv(ctx, query.day),
};

export function handle(route: string, req: Req): { status: number; body: unknown } {
  const handler = routes[route];
  if (!handler) return { status: 404, body: "no such route" };
  try {
    return { status: 200, body: handler(req) };
  } catch (e) {
    const status = e instanceof NotFound ? 404 : e instanceof Forbidden ? 403 : e instanceof Conflict ? 409 : 500;
    return { status, body: status === 500 ? "server error" : (e as Error).message };
  }
}
