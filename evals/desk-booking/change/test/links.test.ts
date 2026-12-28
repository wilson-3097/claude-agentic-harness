import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createBooking } from "../src/bookings.ts";
import { cancelByLink, createLink } from "../src/links.ts";
import { store } from "../src/store.ts";
import { ana, reset, zed } from "./helpers.ts";

beforeEach(reset);

test("a guest cancels with the link", () => {
  const b = createBooking(ana, "r1", { day: "2026-03-02", start: 540, end: 600 });
  assert.equal(cancelByLink(createLink(ana, b.id)).status, "cancelled");
  assert.deepEqual(store.refunds, [{ bookingId: b.id, cents: 1000 }]);
});
test("another organisation cannot make a link, and a wrong link does nothing", () => {
  const b = createBooking(ana, "r1", { day: "2026-03-02", start: 540, end: 600 });
  assert.throws(() => createLink(zed, b.id), /booking/);
  assert.throws(() => cancelByLink("nope"), /link/);
});
