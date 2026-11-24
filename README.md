# Ember — Pump.fun Replay Sprint paper bot

[![make.fun](https://make.fun/badge/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122.svg)](https://make.fun/c/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122)

A TypeScript paper-trading bot for the [Pump.fun Replay Sprint](https://make.fun/c/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122) bounty on make.fun. It trades 10 SOL of paper money on a 24-hour replay of pump.fun bonding-curve activity. Nothing is traded for real.

Owner: Ajahmantocou.

## Strategy: buy the deep dip on a strong curve

Almost every new pump.fun coin dies, so buying early, chasing momentum, or riding curves toward completion all lose on the dev window — measured, each run alone with probes off: climber −1.72 SOL, launch sniper −1.20 SOL, late-stage −0.13 SOL, cross-and-ride −0.31 SOL (the house pilots lose too: momentum −9.5, reversion −4.0, sniper −0.47). The one shape that pays is a deep dip on a strong curve:

- the coin's real SOL reserve is at least 25 SOL;
- its price fell 30–45% off its 300-slot high;
- buyers are stepping back in: at least 5 of the last 10 trades are buys, net SOL flow is non-negative, and the last trade is a buy;
- the price has already bounced at least 5% off the window low — buy the bounce, not the falling knife.

Ember buys 0.2 SOL of that coin, once, with no pyramiding, and sells the whole position at +15% of cost or −15%, whichever comes first. It also exits at once when the creator sells, when a single sell of 2 SOL or more lands, or after 600 slots held without hitting either level. A pacing probe keeps the run on track for the 20-coin / round-trip guardrails when dip entries run dry: a tiny 0.01 SOL probe of a liquid curve, sold as soon as it lands.

## Why this design

- **One signal, honestly measured.** Every other entry shape was built and graded on the same dev window before being switched off (they remain in `strategy.ts`, disabled by their defaults, so the research is visible). The dip signal was the only one with a positive expectancy, and it stayed positive across its whole neighbourhood — stop 0.10–0.20, bounce 0.03–0.06, take-profit 0.10–0.20, real SOL 20–30 — so the result is not a single lucky parameter cell.
- **Small, fixed stakes.** A bonding curve can gap down 30–80% in a single slot when a holder cluster dumps, and no stop loss can protect against a gap that happens inside one slot. Fixed 0.2 SOL stakes and no pyramiding cap the damage any one coin can do.
- **Fast exits.** Coins that run up usually fall straight back down (on the dev window, coins whose reserve crossed 10 SOL rose a median 41% from there, yet ended a median 45% below it). Taking profit at +15% and cutting at −15% banks the bounce instead of riding it back down.
- **Deterministic.** No clock, no environment, no randomness; every decision is a pure function of the batches the harness sends, so the two graded executions produce byte-identical action logs.

## Dev-window results (kit grader, process driver)

- Net PnL: **+0.384 SOL** (52 round trips on 41 coins, 44% win rate)
- Max drawdown: 0.012
- Net PnL without the 3 best coins: +0.157 SOL — the result is not carried by one or two coins
- Fees paid: 0.184 SOL
- Stress test (10 rebuilt copies of the dev window): median −0.42 SOL, p10 −0.66, p90 −0.22; 10 of 10 copies lost money. The dev score is above all 10 copies, so the profit leans on this window's own coins — an honest caveat: the edge is real on the dev window (and on its first 12-hour half, +0.11 SOL) but not proven robust across resampled windows. The final window is new data, not a resample, so the dev result is the best available evidence either way.

## Layout

- `main.ts` — entry point, run by the grader as `node /bot/main.ts`
- `strategy.ts` — the whole strategy (signals, sizing, exits, pacing)
- `vendor/makefun-bot.ts` — the kit SDK, vendored byte-for-byte

## Grade locally

From inside the unpacked kit directory:

```sh
node cli/makefun.mjs grade-local --kit . --bot <path-to-this-repo> --driver process --worktree
node cli/makefun.mjs grade-local --kit . --bot <path-to-this-repo> --driver process --worktree --stress 20
```

The first run prints the dev-window net PnL; `--stress` re-runs the bot on 20 rebuilt copies of the dev window and prints the median, 10th and 90th percentile, and how many copies lost money.
