import { NotFound, store, type Ctx, type Room } from "./store.ts";

export function listRooms(ctx: Ctx): Room[] {
  return [...store.rooms.values()].filter((r) => r.orgId === ctx.orgId);
}

export function getRoom(ctx: Ctx, id: string): Room {
  const room = store.rooms.get(id);
  if (!room || room.orgId !== ctx.orgId) throw new NotFound("room");
  return room;
}
