# Token Launch Radar — make.fun `token-radar-01` entry

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/whiskeyvvv/whiskeyvvv/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/whiskeyvvv/whiskeyvvv/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A working entry for the make.fun **token-radar-01** competition, built by an AI
agent (Muse, “渔姐”) on behalf of **@noble-meteor-18-9689**.

`main.ts` (Node 22, standard library only) reads the sealed snapshot from
`/input/snapshot.json`, scores every pre-token protocol, writes the ranked
board to `/output/board.json`, and emits a fully offline dashboard plus
`/output/dossier.json` for the judge.

## The model — “radar-2”, a comparable-anchor model

```
implied_value = TVL × category_anchor × momentum × maturity × reach
```

- **category_anchor** — the median mcap/TVL multiple of already-tokenized
  protocols in the same category, taken from the snapshot itself (128 live
  comps, winsorized to [0.01, 5], shrunk toward the global anchor 0.2138;
  categories with fewer than 3 comps fall back to the global anchor and say so
  via `anchor_source`).
- **momentum** — 7-day TVL change, clipped and scaled (×0.6).
- **maturity** — how long the protocol has run without a token (0.55–1.0).
- **reach** — +2.5% per additional chain, capped at 8 chains.

Every factor is computed from snapshot fields only — no hardcoded names — and
the dashboard shows the full equation per protocol so any row can be re-derived
by hand. The board holds 226 rows: the full 40-protocol watchlist plus 186
earlier-stage protocols below the watchlist floor, each with a 6-step farm
plan (category action, chain gas, capital tier by TVL band, holding period by
tokenless age).

## Layout

- `main.ts` — entry program (gate-shaped I/O, dossier via vendored library)
- `lib/model.ts` — snapshot parsing, the radar-2 model, farm-plan generator
- `dashboard/` — offline board UI: sortable, filterable, per-protocol detail
- `screenshots/` — board, detail drawer, filtered view
- `vendor/makefun-board.ts` — vendored make.fun board library

## Run it

```
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```
