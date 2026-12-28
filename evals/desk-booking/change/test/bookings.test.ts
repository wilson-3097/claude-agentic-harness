import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { cancelBooking, createBooking, listBookings, moveBooking } from "../src/bookings.ts";
import { store } from "../src/store.ts";
import { ana, boss, reset, zed } from "./helpers.ts";

const day = "2026-03-02";
beforeEach(reset);

test("a taken room is refused", () => {
  createBooking(ana, "r1", { day, start: 540, end: 600 });
  assert.throws(() => createBooking(boss, "r1", { day, start: 570, end: 630 }), /taken/);
});
test("another organisation's room is not found", () => {
  assert.throws(() => createBooking(zed, "r1", { day, start: 540, end: 600 }), /room/);
});
test("the list holds only this organisation's active bookings", () => {
  createBooking(zed, "z1", { day, start: 540, end: 600 });
  const b = createBooking(ana, "r1", { day, start: 540, end: 600 });
  const page = listBookings(ana);
  assert.deepEqual([page.items.map((x) => x.id), page.total, page.page], [[b.id], 1, 1]);
});
test("a booking moves only to a free room with the same price", () => {
  store.rooms.set("r3", { id: "r3", orgId: "acorn", name: "Fir", centsPerHour: 1000 });
  const b = createBooking(ana, "r1", { day, start: 540, end: 600 });
  assert.throws(() => moveBooking(ana, b.id, "r2"), /prices/);
  assert.equal(moveBooking(ana, b.id, "r3").roomId, "r3");
});
test("cancelling refunds what was paid, once", () => {
  const b = createBooking(ana, "r1", { day, start: 540, end: 600 });
  cancelBooking(ana, b.id);
  assert.throws(() => cancelBooking(ana, b.id), /already/);
  assert.deepEqual(store.refunds, [{ bookingId: b.id, cents: 1000 }]);
});
