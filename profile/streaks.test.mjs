import assert from "node:assert/strict";
import test from "node:test";
import { calculateStreaks } from "./streaks.mjs";

test("longest streak dates start at the first active day after an inactive day", () => {
  const result = calculateStreaks([
    { date: "2026-11-18", count: 0 },
    { date: "2026-11-19", count: 4 },
    { date: "2026-11-20", count: 2 },
    { date: "2026-11-21", count: 0 },
  ], "2026-11-22");

  assert.deepEqual(result.longest, {
    count: 2,
    startDate: "2026-11-19",
    endDate: "2026-11-20",
  });
});

test("current streak includes yesterday when today has no contributions", () => {
  const result = calculateStreaks([
    { date: "2026-12-19", count: 1 },
    { date: "2026-12-20", count: 3 },
    { date: "2026-12-21", count: 2 },
    { date: "2026-12-22", count: 0 },
  ], "2026-12-22");

  assert.deepEqual(result.current, {
    count: 3,
    startDate: "2026-12-19",
    endDate: "2026-12-21",
  });
});

test("current streak includes today when today's contribution is present", () => {
  const result = calculateStreaks([
    { date: "2026-12-21", count: 1 },
    { date: "2026-12-22", count: 1 },
  ], "2026-12-22");

  assert.deepEqual(result.current, {
    count: 2,
    startDate: "2026-12-21",
    endDate: "2026-12-22",
  });
});
