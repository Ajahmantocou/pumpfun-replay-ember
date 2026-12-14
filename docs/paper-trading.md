# Paper Trading

Paper trading means running a strategy with simulated money: the bot makes the same decisions it would live, but orders are filled against recorded or simulated prices instead of a real venue. No real funds are at risk, which makes it the right way to test logic, sizing, and risk limits before going live.

## Replay backtesting

A replay feeds historical market data to the strategy in chronological order, bar by bar or tick by tick, as if it were arriving live. Done honestly — no peeking at future data, decisions only on information available at that moment — a replay shows how the rules would have behaved on that history.

Its limits matter as much as its results:

- **One history** — the replay covers one past period. A strategy tuned until it wins on that period may be overfitted to noise that will not repeat.
- **Survivorship and selection** — replaying only tokens or markets that are known today, or only windows that look interesting, flatters the results.
- **Idealised fills** — replays often fill at the recorded price, in full, instantly. Real orders face spread, partial fills, latency, and failed transactions.

## Slippage

Slippage is the difference between the price that triggered a decision and the price actually filled. On a bonding curve, your own buy moves the price up and your own sell moves it down, so larger orders slip more. A replay that ignores slippage overstates profit, especially for strategies that trade often or in size relative to liquidity.

## Why live results differ

Live trading adds everything the replay assumed away: real slippage and fees, network latency, competing bots trading the same dip, orders that fail or land late, and market conditions unlike the replay window. Treat a good replay result as evidence the logic is sound and worth testing small — not as a promise of live profit.
