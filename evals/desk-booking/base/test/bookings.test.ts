import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { cancelBooking, createBooking, listBookings } from "../src/bookings.ts";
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
  assert.deepEqual(listBookings(ana).map((x) => x.id), [b.id]);
});
test("cancelling refunds what was paid, once", () => {
  const b = createBooking(ana, "r1", { day, start: 540, end: 600 });
  cancelBooking(ana, b.id);
  assert.throws(() => cancelBooking(ana, b.id), /already/);
  assert.deepEqual(store.refunds, [{ bookingId: b.id, cents: 1000 }]);
});
