import type { Room } from "./store.ts";

export const priceOf = (room: Room, start: number, end: number): number => Math.round((room.centsPerHour * (end - start)) / 60);
