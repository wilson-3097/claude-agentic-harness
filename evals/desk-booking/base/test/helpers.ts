import { store, type Ctx } from "../src/store.ts";

export const ana: Ctx = { userId: "ana", orgId: "acorn", role: "member" };
export const boss: Ctx = { userId: "boss", orgId: "acorn", role: "admin" };
export const zed: Ctx = { userId: "zed", orgId: "zebra", role: "admin" };

export function reset(): void {
  store.rooms.clear(); store.bookings.clear(); store.refunds.length = 0;
  store.rooms.set("r1", { id: "r1", orgId: "acorn", name: "Oak", centsPerHour: 1000 });
  store.rooms.set("r2", { id: "r2", orgId: "acorn", name: "Elm", centsPerHour: 1500 });
  store.rooms.set("z1", { id: "z1", orgId: "zebra", name: "Den", centsPerHour: 900 });
}
