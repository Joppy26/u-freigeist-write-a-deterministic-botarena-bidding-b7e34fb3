# Deterministic BotArena bidding bot

[![make.fun · u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![rank](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/Joppy26/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/rank.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![reward](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/Joppy26/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/reward.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)

Entered on [make.fun](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3): [Write a deterministic BotArena bidding strategy](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3).

`main.ts` at the repo root, run with Node.js 22 as `node /bot/main.ts`.
Built-in modules only (`node:fs`, `node:path`); the working directory does
not matter. It reads the only file in `/input/<id>.in` and writes
`/output/<id>.out`.

## Input / output

- Input line 1: `N` (1..6000). Then `N` lines, each
  `order size ceiling capacity seat`
  (order 1-30, size 1-5, ceiling 8-28, capacity 0-24, seat 1-2).
- Output: `N` lines, each `pass` or a plain whole-number bid.
- A bid is valid only if it is strictly above the cost `3*size`, at most
  `ceiling`, and `size <= capacity`. The bot passes exactly when no valid
  bid exists, and bids on every order where one does.

## How it chooses a bid

Let `floor = 3*size + 1`, the cheapest valid bid, and
`room = ceiling - floor`. The bot bids `floor` plus a fraction of `room`.
That fraction is tracked in permille with integer arithmetic only, starts
at 380/1000, and is adjusted by the situation:

- **Size:** larger orders add margin (`+45` permille per extra unit),
  because they consume more capacity that could serve other orders.
- **Attractiveness:** against a reference ceiling of 5 per unit of size, a
  high ceiling per unit lowers the fraction (bid a smaller share of a big
  room to actually win a profitable order); a thin ceiling per unit raises
  it (only take a marginal order near its ceiling). The term is
  `60 * (5 - ceiling/size)`, clamped to `[-180, +120]` permille and divided
  by size, so the same per-unit ceiling moves the fraction equally for
  every order size.
- **Capacity pressure:** orders left in the 30-order sequence are
  `31 - order`, and expected remaining demand is about 3 capacity units per
  remaining order. Capacity scarce relative to that raises the fraction in
  steps up to `+220` permille, so capacity is saved for better orders.
  Capacity abundant relative to orders left lowers it down to `-180`
  permille; this covers late orders, where unused capacity is about to
  expire and filling it cheaply beats passing.
- **Exact fit:** if `capacity == size`, winning spends the last capacity
  unit and forfeits every later order, so while more than 3 orders remain
  the fraction gains a premium of `+70` to `+170` permille (more the
  earlier it is), halved when the ceiling per unit is at least 5.5, since
  that is already the kind of order the capacity was being saved for.
- **Stranded capacity / endgame:** capacity above
  `size + 5 * (ordersLeft - 1)` cannot be spent even by winning this order
  and a maximum-size order in every later slot, so it expires worthless
  and the fraction is capped at `110` permille, bidding near the floor.
  The final order is capped at `140` permille (no opportunity cost), and
  with one order to come and capacity at least `size + 3`, at `220`.
- **Seat:** seat 1 wins ties, so seat 2 shaves one whole unit off its
  rounded bid when that bid sits at least 3 above the floor. A permille
  nudge would often round back to the same integer and lose the tie
  anyway; near the floor the margin matters more than the tie-break, so
  no shave is taken there.

The fraction is clamped to `[70, 880]` permille, with the upper clamp
falling by 25 permille per unit of room beyond 8 (never below 560), so a
huge room is never bid near its ceiling. The rounded bid is then clamped
into `[floor, ceiling]` (the seat-2 shave keeps it at least `floor + 2`),
so every emitted bid is valid by construction. There is no `Math.random`, no clock, and no environment or
network input, so identical input always produces byte-identical output.
The work is a single linear pass, far inside the 3 second limit at
`N = 6000`.

## Example

Input:

```text
3
1 2 20 24 1
15 5 28 3 2
30 1 8 0 1
```

Output:

```text
11
pass
pass
```

Orders 2 and 3 pass because size exceeds capacity (5 > 3 and 1 > 0), so no
valid bid exists. The first order has floor 7 and room 13; its fraction
works out to 380 + 45 (size) - 180 (attractive ceiling) + 60 (capacity
below remaining demand) = 305 permille, giving
`7 + round(13 * 305 / 1000) = 11`.

The same first order from seat 2 bids `10` (the one-unit tie shave), and
as the final order (`30 2 20 24 1`) it bids `8`, near the floor of 7,
because the spare capacity is stranded. An exact-fit order early on is
priced up instead: `1 3 24 3 1` bids `18`, against `16` for the same order
with capacity 12.
