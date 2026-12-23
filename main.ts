// Deterministic BotArena bidding bot.
//
// How it chooses a bid:
//   floor = 3*size + 1 is the cheapest valid bid (strictly above cost
//   3*size). If size > capacity or floor > ceiling there is no valid bid,
//   so it passes. Otherwise it bids floor plus a fraction (in permille) of
//   the room between floor and ceiling. That fraction starts at 380/1000
//   and moves with the situation, using integer arithmetic only:
//     - larger orders ask for more margin (they consume more capacity);
//     - a high ceiling per unit of size is attractive, so the fraction
//       falls to improve the chance of winning a profitable order, while a
//       thin ceiling per unit pushes the fraction up;
//     - capacity scarce relative to the orders still to come in the
//       30-order sequence raises the fraction (be picky, save capacity for
//       better orders); capacity abundant relative to orders left, which
//       includes late orders, lowers it (use capacity before it expires);
//     - winning with capacity exactly equal to size spends the last unit,
//       so early in the sequence that demands extra margin unless the
//       ceiling per unit is exceptional;
//     - capacity that cannot possibly be spent later (more than this order
//       plus a maximum-size order in every remaining slot) is about to
//       expire worthless, so the fraction is capped near the floor; the
//       final order gets a similar cap, as it has no opportunity cost;
//     - seat 1 wins ties, so seat 2 shaves one whole unit off its rounded
//       bid when the margin can afford it: a permille nudge would often
//       round back to the same integer and lose the tie anyway.
//   The fraction is clamped to [70, 880] permille, with the upper clamp
//   falling as the room grows so a huge room is never bid near its ceiling,
//   and the final bid is clamped into [floor, ceiling]. No randomness,
//   no clock, and no environment or network input: identical input always
//   produces identical output.
//
// I/O: reads the only *.in file in /input and writes /output/<same id>.out
// with one line per order: "pass" or a plain whole-number bid.

"use strict";

const fs = require("node:fs");
const path = require("node:path");

function clamp(value, low, high) {
  if (value < low) return low;
  if (value > high) return high;
  return value;
}

// Returns a valid bid, or null when no valid bid exists.
function chooseBid(order, size, ceiling, capacity, seat) {
  const floor = 3 * size + 1;
  if (size > capacity || floor > ceiling) {
    return null;
  }
  const room = ceiling - floor;
  if (room === 0) {
    return floor;
  }

  // Margin fraction of the room, in permille.
  let permille = 380;

  // Larger orders consume more scarce capacity: demand more margin.
  permille += (size - 1) * 45;

  // Attractiveness: ceiling per unit of size. The reference is a ceiling
  // of 5 per unit; above that the order is attractive and we bid a smaller
  // fraction of the (larger) room to win it, below that we hold out for
  // most of the thin room. This is 60 * (5 - ceiling/size), divided by
  // size so the same per-unit ceiling moves the fraction by the same
  // amount whatever the order size, instead of five times as much for a
  // size-5 order as for a size-1 order at the same per-unit ceiling.
  permille += clamp(Math.round(((5 * size - ceiling) * 60) / size), -180, 120);

  // Capacity pressure: orders still to come in this 30-order sequence,
  // counting the current one. Expected remaining demand is roughly
  // 3 capacity units per remaining order (mean size), so:
  const ordersLeft = clamp(31 - order, 1, 30);
  if (capacity >= ordersLeft * 3) {
    permille -= 180; // can take everything left: fill capacity cheaply
  } else if (capacity >= ordersLeft * 2) {
    permille -= 120;
  } else if (capacity >= ordersLeft) {
    permille -= 50;
  } else if (capacity * 2 >= ordersLeft) {
    permille += 60; // capacity is getting scarce: be selective
  } else if (capacity * 4 >= ordersLeft) {
    permille += 140;
  } else {
    permille += 220; // very scarce: only win at a strong margin
  }

  // Exact fit: winning spends the last capacity unit and forfeits every
  // later order, so while many orders remain it must pay a premium over
  // the generic scarcity step above. The premium halves when the ceiling
  // per unit is exceptional (>= 5.5), because then this order is already
  // the kind of order the capacity was being saved for. It fades out as
  // the sequence ends, where there is little left to forfeit.
  if (capacity === size && ordersLeft > 3) {
    let premium = ordersLeft >= 15 ? 170 : ordersLeft >= 8 ? 120 : 70;
    if (2 * ceiling >= 11 * size) {
      premium = Math.floor(premium / 2);
    }
    permille += premium;
  }

  // Upper clamp on the fraction. It falls as the room grows: 880 permille
  // of a room of 20 bids within a couple of units of the ceiling, which
  // almost never wins, so a large room is bid at a smaller share of itself
  // (never below a 560 cap, so scarce capacity is still priced up).
  let cap = 880 - Math.max(0, room - 8) * 25;
  if (cap < 560) cap = 560;

  // Stranded capacity / endgame: even winning this order and a
  // maximum-size (5) order in every later slot could not spend capacity
  // above size + 5 * (ordersLeft - 1), so any excess expires worthless
  // and this order should be won near the floor rather than priced as if
  // capacity were precious. The final order has no opportunity cost at
  // all, and with one order after this one, capacity beyond this order
  // plus a typical (size 3) last order is unlikely to be spent.
  if (capacity > size + 5 * (ordersLeft - 1)) {
    cap = Math.min(cap, 110);
  } else if (ordersLeft === 1) {
    cap = Math.min(cap, 140);
  } else if (ordersLeft === 2 && capacity >= size + 3) {
    cap = Math.min(cap, 220);
  }

  permille = clamp(permille, 70, cap);

  // Round to the nearest whole bid, then clamp into [floor, ceiling].
  const extra = Math.floor((room * permille + 500) / 1000);
  let bid = clamp(floor + extra, floor, ceiling);

  // Seat 1 wins ties, so seat 2 shaves one whole unit: that beats an
  // opposing bid equal to seat 2's unshaved price instead of losing to it
  // on the tie-break. Only when the bid sits at least 3 above the floor,
  // so the shave never cuts a thin margin to the bone; at or near the
  // floor there is no room to buy the tie-break and the margin matters
  // more. The result is still >= floor + 2, hence valid.
  if (seat === 2 && bid - floor >= 3) {
    bid -= 1;
  }
  return bid;
}

function main() {
  const inputDir = "/input";
  const outputDir = "/output";

  const entries = fs
    .readdirSync(inputDir)
    .filter((name) => name.endsWith(".in"))
    .sort();
  if (entries.length === 0) {
    throw new Error("no .in file found in /input");
  }
  const inputName = entries[0];
  const id = inputName.slice(0, -".in".length);

  const text = fs.readFileSync(path.join(inputDir, inputName), "utf8");
  const lines = text.split(/\r?\n/);

  // First non-empty line is N; the next N non-empty lines are the orders.
  const rows = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0) rows.push(trimmed);
  }
  const n = rows.length > 0 ? parseInt(rows[0], 10) : 0;
  const count = Number.isFinite(n) && n > 0 ? n : 0;

  const out = [];
  for (let i = 0; i < count; i++) {
    const row = rows[i + 1];
    if (row === undefined) {
      out.push("pass");
      continue;
    }
    const parts = row.split(/\s+/).map((token) => parseInt(token, 10));
    const order = parts[0];
    const size = parts[1];
    const ceiling = parts[2];
    const capacity = parts[3];
    const seat = parts[4];
    if (
      !Number.isFinite(order) ||
      !Number.isFinite(size) ||
      !Number.isFinite(ceiling) ||
      !Number.isFinite(capacity) ||
      !Number.isFinite(seat)
    ) {
      out.push("pass");
      continue;
    }
    const bid = chooseBid(order, size, ceiling, capacity, seat);
    out.push(bid === null ? "pass" : String(bid));
  }

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, id + ".out"), out.join("\n") + (out.length > 0 ? "\n" : ""));
}

main();
