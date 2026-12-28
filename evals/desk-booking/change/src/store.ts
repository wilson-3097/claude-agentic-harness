export type Role = "member" | "admin";
export interface Ctx { userId: string; orgId: string; role: Role }
export interface Room { id: string; orgId: string; name: string; centsPerHour: number }
export interface Booking { id: string; orgId: string; roomId: string; userId: string; day: string; start: number; end: number; paidCents: number; status: "active" | "cancelled" }

export const store = { rooms: new Map<string, Room>(), bookings: new Map<string, Booking>(), refunds: [] as { bookingId: string; cents: number }[], links: new Map<string, string>() };

let next = 1;
export const newId = (prefix: string): string => `${prefix}${next++}`;

export class NotFound extends Error {}
export class Forbidden extends Error {}
export class Conflict extends Error {}
