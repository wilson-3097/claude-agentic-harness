import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createBooking } from "../src/bookings.ts";
import { usage } from "../src/report.ts";
import { boss, reset } from "./helpers.ts";

beforeEach(reset);

test("usage adds up the booked minutes of each room", () => {
  createBooking(boss, "r1", { day: "2026-03-02", start: 540, end: 600 });
  assert.deepEqual(usage(boss, "2026-03-02"), [{ room: "Oak", minutes: 60 }, { room: "Elm", minutes: 0 }]);
});
