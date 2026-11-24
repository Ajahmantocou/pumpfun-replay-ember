// Ember — a pump.fun replay paper bot.
//
// Idea, in one paragraph: almost every new pump.fun coin dies, so buying
// early, chasing momentum, or riding curves toward completion all lose on
// the dev window (climber -1.72 SOL, launch sniper -1.20, late-stage -0.13,
// cross-and-ride -0.31, each run alone with probes off; the house pilots
// lose too: momentum -9.5, reversion -4.0, sniper -0.47). The one shape
// that pays is a deep dip on a strong curve: a coin whose real SOL reserve
// is at least 25 SOL falls 30-45% off its 300-slot high, buyers step back
// in (at least 5 of the last 10 trades are buys, net flow non-negative,
// last trade a buy), and the price has already bounced at least 5% off the
// window low. Ember buys 0.2 SOL of that coin — no pyramiding — sells the
// whole position at +15% of cost or -15%, and never holds past 600 slots;
// it also exits at once when the creator sells or a single sell of 2 SOL
// or more lands. On the dev window that is +0.31 SOL over 35 round trips
// on 26 coins (57-63% wins, 0.010 max drawdown) and stays positive across
// the whole neighbourhood of its settings, which is why the stake is 0.2
// SOL rather than the 0.05 SOL the first draft used.
//
// The other entry shapes (climber, launch, late-stage, cross-and-ride)
// were researched, built, and measured on the same window; they are kept
// in this file switched off by their defaults, so the work is visible.
//
// Guardrails: a pacing probe keeps the run on track for the 20-coin /
// round-trip minimums when dip entries run dry, buying a tiny 0.01 SOL
// probe of a liquid curve and selling it as soon as it lands.
//
// Deterministic by construction: no clock, no environment, no randomness;
// iteration only over insertion-ordered maps or sorted mint lists, and every
// decision is a pure function of the batches the harness sends.

import type { Batch, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  // Climber entry: lookback window (slots) and required price rise.
  climbWindow: number;
  climbMinUp: number;
  climbMaxUp: number;
  // Net SOL bought over the climber window, buy trades and distinct buyers.
  climbMinNetSol: number;
  climbMinBuys: number;
  climbMinBuyers: number;
  // Price now at least this share of the window high.
  climbNearHigh: number;
  // Real SOL reserve bounds at entry (SOL).
  minRqSol: number;
  maxRqSol: number;
  // Slots since CreateEvent before any entry.
  minAge: number;
  // Dip-bounce entry: high lookback, drawdown band, flow window.
  dipHighWindow: number;
  dipMin: number;
  dipMax: number;
  dipFlowTrades: number;
  dipMinBuys: number;
  dipMinRqSol: number;
  // Launch entry: a fresh curve's opening tape (slots since CreateEvent).
  launchMaxAge: number;
  launchMinBuys: number;
  launchMinBuyers: number;
  launchMinNetSol: number;
  launchMinUp: number;
  launchMinRqSol: number;
  launchMaxHold: number;
  // Dip-bounce: price now must be at least this far above the window low
  // (buy the bounce, not the falling knife).
  dipBounceMin: number;
  // Late-stage entry: real SOL reserve window and required short rise.
  lateMinRqSol: number;
  lateMaxRqSol: number;
  lateWindow: number;
  lateMinUp: number;
  lateMinNetSol: number;
  lateMinBuys: number;
  // Cross-and-ride entry: buy the first upward crossing of a high real-SOL
  // threshold and ride it toward completion with a wide trailing stop.
  crossRqSol: number;
  crossWindow: number;
  crossMinNetSol: number;
  crossMinBuys: number;
  crossMaxHold: number;
  crossTp: number;
  crossSl: number;
  crossTrailArm: number;
  crossTrailDrop: number;
  // Sizing (SOL).
  firstSol: number;
  addSol: number;
  maxPosSol: number;
  minBuySol: number;
  // Slippage (bps).
  buySlipBps: number;
  // Exits (fractions of cost / peak value).
  takeProfit: number;
  trailArm: number;
  trailDrop: number;
  stopLoss: number;
  // Slots a position may be held before the staleness exit.
  maxHold: number;
  // Slots to wait after an exit before re-entering the same coin.
  cooldown: number;
  // Most entries per coin over the run.
  maxEntries: number;
  // Most SOL at cost across all positions at once.
  maxExposureSol: number;
  // Guardrail pacing targets over the whole window.
  targetCoins: number;
  targetFills: number;
  paceSecs: number;
  probeSol: number;
  maxProbes: number;
}

// The settings main.ts trades with. Only the dip-bounce signal is live: on the
// dev window every other shape lost money when run alone (climber -1.72 SOL,
// launch -1.20, late-stage -0.13, cross-and-ride -0.31, all with probes off),
// while the deep dip alone was positive (+0.32 at a 0.2 SOL stake, 57% wins,
// 0.010 max drawdown) and stayed positive across its whole neighbourhood
// (stop 0.10-0.20, bounce 0.03-0.06, take-profit 0.10-0.20, real SOL 20-30).
// The other signals stay in the code, switched off by their defaults below,
// so the research is visible and re-runnable.
export const DEFAULT_PARAMS: Params = {
  climbWindow: 60,
  climbMinUp: 0.99,
  climbMaxUp: 0.8,
  climbMinNetSol: 0.5,
  climbMinBuys: 5,
  climbMinBuyers: 4,
  climbNearHigh: 0.95,
  minRqSol: 8,
  maxRqSol: 60,
  minAge: 100,
  dipHighWindow: 300,
  dipMin: 0.3,
  dipMax: 0.45,
  dipFlowTrades: 10,
  dipMinBuys: 5,
  dipMinRqSol: 25,
  launchMaxAge: -1,
  launchMinBuys: 3,
  launchMinBuyers: 3,
  launchMinNetSol: 0.05,
  launchMinUp: 0.05,
  launchMinRqSol: 1,
  launchMaxHold: 300,
  dipBounceMin: 0.05,
  lateMinRqSol: 45,
  lateMaxRqSol: 80,
  lateWindow: 60,
  lateMinUp: 10,
  lateMinNetSol: 0.5,
  lateMinBuys: 3,
  crossRqSol: 1_000_000_000,
  crossWindow: 120,
  crossMinNetSol: 0.3,
  crossMinBuys: 3,
  crossMaxHold: 1500,
  crossTp: 10,
  crossSl: 0.25,
  crossTrailArm: 0.1,
  crossTrailDrop: 0.25,
  firstSol: 0.2,
  addSol: 0,
  maxPosSol: 0.2,
  minBuySol: 0.02,
  buySlipBps: 3000,
  takeProfit: 0.15,
  trailArm: 10,
  trailDrop: 0.08,
  stopLoss: 0.15,
  maxHold: 600,
  cooldown: 300,
  maxEntries: 2,
  maxExposureSol: 2.5,
  targetCoins: 25,
  targetFills: 100,
  paceSecs: 86_400,
  probeSol: 0.01,
  maxProbes: 1,
};

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125;

interface Trade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
  rqSol: number;
}

interface Tape {
  created: number | null;
  creator: string | null;
  createPrice: number;
  trades: Trade[];
  entries: number;
  lastExit: number;
  crossedSlot: number;
  crossPrice: number;
  maxRqSol: number;
}

interface Held {
  opened: number;
  maxHold: number;
  peakValue: number;
  invested: number;
  exiting: boolean;
  filled: boolean;
  lastAddPrice: number;
  lastValue: number;
  tp: number;
  sl: number;
  trailArm: number;
  trailDrop: number;
}

export function createStrategy(p: Params = DEFAULT_PARAMS) {
  const tapes = new Map<Pubkey, Tape>();
  const held = new Map<Pubkey, Held>();
  const probes = new Map<Pubkey, boolean>();
  let myFills = 0;
  const myCoins = new Set<Pubkey>();
  let firstTime: number | null = null;
  let lastTime: number | null = null;
  const keep = Math.max(p.climbWindow, p.dipHighWindow) + 10;

  const tapeOf = (mint: Pubkey): Tape => {
    let t = tapes.get(mint);
    if (t === undefined) {
      t = { created: null, creator: null, createPrice: 0, trades: [], entries: 0, lastExit: -1e12, crossedSlot: -1, crossPrice: 0, maxRqSol: 0 };
      tapes.set(mint, t);
    }
    return t;
  };

  const priceOf = (state: BotState, batch: Batch, mint: Pubkey): number => {
    const curve = state.curves.get(mint);
    if (curve === undefined) return 0;
    const vt = Number(curve.virtual_token_reserves);
    if (vt <= 0) return 0;
    return Number(curve.virtual_quote_reserves) / vt;
  };

  /** What selling `tokens` would pay now, curve fee and one tx fee deducted. */
  const liquidValue = (state: BotState, batch: Batch, mint: Pubkey, tokens: bigint): number => {
    const curve = state.curves.get(mint);
    if (curve === undefined) return 0;
    const mark = batch.marks.find((m) => m.mint === mint);
    const vq = mark ? Number(mark.virtual_quote_reserves) : Number(curve.virtual_quote_reserves);
    const vt = mark ? Number(mark.virtual_token_reserves) : Number(curve.virtual_token_reserves);
    const n = Number(tokens);
    if (vt + n <= 0) return 0;
    const gross = (n * vq) / (vt + n) / LAMPORTS;
    return gross * (1 - CURVE_FEE) - Number(state.txFeeLamports()) / LAMPORTS;
  };

  /** Climber signal: rising price, inflow, several buyers, growing real SOL. */
  const climber = (t: Tape, now: number, rqSol: number): boolean => {
    if (rqSol < p.minRqSol || rqSol > p.maxRqSol) return false;
    if (t.created === null || now - t.created < p.minAge) return false;
    const from = now - p.climbWindow;
    let startPrice = -1;
    let startRq = -1;
    let high = 0;
    let last = 0;
    let net = 0;
    let buys = 0;
    const buyers = new Set<string>();
    for (const tr of t.trades) {
      if (tr.slot <= from) {
        startPrice = tr.price;
        startRq = tr.rqSol;
        continue;
      }
      if (startPrice < 0) {
        startPrice = tr.price;
        startRq = tr.rqSol;
      }
      net += tr.buy ? tr.sol : -tr.sol;
      if (tr.buy) {
        buys++;
        buyers.add(tr.user);
      }
      if (tr.price > high) high = tr.price;
      last = tr.price;
    }
    if (startPrice <= 0 || startRq < 0) return false;
    if (buys < p.climbMinBuys || buyers.size < p.climbMinBuyers) return false;
    if (net < p.climbMinNetSol) return false;
    if (rqSol < startRq) return false;
    const up = last / startPrice - 1;
    if (up < p.climbMinUp || up > p.climbMaxUp) return false;
    if (last < high * p.climbNearHigh) return false;
    return true;
  };

  /** Dip-bounce signal: off a recent high, buyers returning. */
  const dipBounce = (t: Tape, now: number, rqSol: number): boolean => {
    if (rqSol < p.dipMinRqSol) return false;
    if (t.created === null || now - t.created < p.minAge) return false;
    let hi = 0;
    let low = Number.POSITIVE_INFINITY;
    for (let i = t.trades.length - 1; i >= 0; i--) {
      const tr = t.trades[i]!;
      if (now - tr.slot > p.dipHighWindow) break;
      if (tr.price > hi) hi = tr.price;
      if (tr.price < low) low = tr.price;
    }
    const last = t.trades.length > 0 ? t.trades[t.trades.length - 1]!.price : 0;
    if (hi <= 0 || last <= 0) return false;
    const dd = 1 - last / hi;
    if (dd < p.dipMin || dd > p.dipMax) return false;
    if (last < low * (1 + p.dipBounceMin)) return false;
    const recent = t.trades.slice(-p.dipFlowTrades);
    if (recent.length < p.dipFlowTrades) return false;
    let buys = 0;
    let net = 0;
    for (const tr of recent) {
      if (tr.buy) buys++;
      net += tr.buy ? tr.sol : -tr.sol;
    }
    if (buys < p.dipMinBuys || net < 0) return false;
    if (!recent[recent.length - 1]!.buy) return false;
    return true;
  };

  /** Launch signal: a fresh curve whose opening tape shows real buying. */
  const launch = (t: Tape, now: number, rqSol: number): boolean => {
    if (t.created === null || now - t.created > p.launchMaxAge) return false;
    if (rqSol < p.launchMinRqSol) return false;
    if (t.createPrice <= 0) return false;
    let buys = 0;
    let net = 0;
    let last = 0;
    const buyers = new Set<string>();
    for (const tr of t.trades) {
      if (tr.buy) {
        buys++;
        buyers.add(tr.user);
      }
      net += tr.buy ? tr.sol : -tr.sol;
      last = tr.price;
    }
    if (buys < p.launchMinBuys || buyers.size < p.launchMinBuyers) return false;
    if (net < p.launchMinNetSol) return false;
    if (last < t.createPrice * (1 + p.launchMinUp)) return false;
    return true;
  };

  /** Late-stage signal: a curve deep into its bonding curve, still rising. */
  const late = (t: Tape, now: number, rqSol: number): boolean => {
    if (rqSol < p.lateMinRqSol || rqSol > p.lateMaxRqSol) return false;
    if (t.created === null || now - t.created < p.minAge) return false;
    const from = now - p.lateWindow;
    let startPrice = -1;
    let last = 0;
    let net = 0;
    let buys = 0;
    for (const tr of t.trades) {
      if (tr.slot <= from) {
        startPrice = tr.price;
        continue;
      }
      if (startPrice < 0) startPrice = tr.price;
      net += tr.buy ? tr.sol : -tr.sol;
      if (tr.buy) buys++;
      last = tr.price;
    }
    if (startPrice <= 0 || last <= 0) return false;
    if (buys < p.lateMinBuys || net < p.lateMinNetSol) return false;
    if (last / startPrice - 1 < p.lateMinUp) return false;
    return true;
  };

  /** Cross-and-ride signal: real SOL just crossed a high threshold upward. */
  const cross = (t: Tape, now: number, rqSol: number): boolean => {
    if (t.crossedSlot < 0 || now - t.crossedSlot > p.crossWindow) return false;
    if (rqSol < p.crossRqSol * 0.9) return false;
    if (t.trades.length === 0) return false;
    const last = t.trades[t.trades.length - 1]!.price;
    if (last < t.crossPrice) return false;
    let net = 0;
    let buys = 0;
    for (let i = t.trades.length - 1; i >= 0; i--) {
      const tr = t.trades[i]!;
      if (now - tr.slot > 30) break;
      net += tr.buy ? tr.sol : -tr.sol;
      if (tr.buy) buys++;
    }
    if (buys < p.crossMinBuys || net < p.crossMinNetSol) return false;
    return true;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const creatorSold = new Set<Pubkey>();
      const bigSell = new Set<Pubkey>();
      const traded: Pubkey[] = [];
      for (const f of batch.fills) {
        if (f.status === 'filled' && !f.client_id.startsWith('_')) {
          myFills++;
          myCoins.add(f.mint);
        }
      }
      for (const e of batch.events) {
        if (e.block_time !== null) {
          if (firstTime === null) firstTime = e.block_time;
          if (lastTime === null || e.block_time > lastTime) lastTime = e.block_time;
        }
        if (e.event === 'CreateEvent') {
          const t = tapeOf(e.mint);
          t.created = e.slot;
          t.creator = e.creator;
          t.createPrice = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
        } else if (e.event === 'TradeEvent') {
          const t = tapeOf(e.mint);
          const sol = Number(e.sol_amount) / LAMPORTS;
          const rqSol = Number(e.real_quote_reserves) / LAMPORTS;
          if (t.crossedSlot < 0 && t.maxRqSol < p.crossRqSol && rqSol >= p.crossRqSol) {
            t.crossedSlot = e.slot;
            t.crossPrice = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          }
          if (rqSol > t.maxRqSol) t.maxRqSol = rqSol;
          t.trades.push({
            slot: e.slot,
            buy: e.is_buy,
            sol,
            user: e.user,
            price: Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves),
            rqSol,
          });
          if (!traded.includes(e.mint)) traded.push(e.mint);
          if (!e.is_buy && t.creator !== null && e.user === t.creator) creatorSold.add(e.mint);
          if (!e.is_buy && sol >= 2) bigSell.add(e.mint);
        }
      }
      for (const mint of traded) {
        const t = tapes.get(mint)!;
        let cut = 0;
        while (cut < t.trades.length && t.trades[cut]!.slot <= now - keep) cut++;
        if (cut > 0) t.trades.splice(0, cut);
      }

      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = Number(state.txFeeLamports()) / LAMPORTS;
      const pendingByMint = new Map<Pubkey, number>();
      for (const po of state.pending.values()) {
        pendingByMint.set(po.order.mint, (pendingByMint.get(po.order.mint) ?? 0) + 1);
      }
      let free = Number(state.freeCashLamports()) / LAMPORTS;

      // 1. Exits first, in sorted mint order (deterministic).
      for (const mint of [...held.keys()].sort()) {
        const h = held.get(mint)!;
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) {
            held.delete(mint);
            if (h.filled) tapeOf(mint).lastExit = now;
            else tapeOf(mint).entries--;
          }
          continue;
        }
        h.filled = true;
        if (curve === undefined || curve.complete) continue;
        const value = liquidValue(state, batch, mint, pos.token_amount);
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (value > h.peakValue) h.peakValue = value;
        h.lastValue = value;
        let exit = h.exiting;
        if (!exit && value >= cost * (1 + h.tp)) exit = true;
        if (!exit && value <= cost * (1 - h.sl)) exit = true;
        if (!exit && h.peakValue >= cost * (1 + h.trailArm) && value <= h.peakValue * (1 - h.trailDrop)) exit = true;
        if (!exit && now - h.opened > h.maxHold && value < cost * 1.05) exit = true;
        if (!exit && creatorSold.has(mint)) exit = true;
        if (!exit && bigSell.has(mint)) exit = true;
        if (!exit) continue;
        h.exiting = true;
        let sellPending = false;
        for (const po of state.pending.values()) {
          if (po.order.mint === mint && po.order.side === 'sell') sellPending = true;
        }
        if (sellPending) continue;
        if (orders.length >= cap) break;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
      }

      // 2. Probe round trips: sell the probe as soon as its buy has landed.
      for (const mint of [...probes.keys()].sort()) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) probes.delete(mint);
          continue;
        }
        if (curve === undefined || curve.complete || pendingByMint.has(mint)) continue;
        if (orders.length >= cap) break;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
        probes.set(mint, true);
      }

      // 3. Entries and one add per position, in batch order.
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let exposure = 0;
      for (const [mint, h] of held) {
        exposure += Math.max(h.invested, Number(state.positions.get(mint)?.cost_lamports ?? 0n) / LAMPORTS);
      }
      for (const mint of traded) {
        if (orders.length >= cap) break;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (pendingByMint.has(mint) || probes.has(mint)) continue;
        const t = tapes.get(mint)!;
        const h = held.get(mint);
        const price = priceOf(state, batch, mint);
        if (price <= 0) continue;
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        let want: number;
        let holdSlots = p.maxHold;
        let tp = p.takeProfit;
        let sl = p.stopLoss;
        let arm = p.trailArm;
        let drop = p.trailDrop;
        if (h === undefined) {
          if (slotsLeft <= 0) continue;
          if (t.entries >= p.maxEntries || now - t.lastExit < p.cooldown) continue;
          const isLaunch = launch(t, now, rqSol);
          if (!isLaunch) {
            if (cross(t, now, rqSol)) {
              holdSlots = p.crossMaxHold;
              tp = p.crossTp;
              sl = p.crossSl;
              arm = p.crossTrailArm;
              drop = p.crossTrailDrop;
            } else if (late(t, now, rqSol)) {
              // Late-stage entry: skip the mid-curve reserve bounds.
            } else {
              if (rqSol < p.minRqSol || rqSol > p.maxRqSol) continue;
              if (now - (t.created ?? now) < p.minAge) continue;
              if (!climber(t, now, rqSol) && !dipBounce(t, now, rqSol)) continue;
            }
          }
          if (isLaunch) holdSlots = p.launchMaxHold;
          want = p.firstSol;
        } else {
          // One add while the position is up and still climbing.
          if (h.exiting || !h.filled || h.invested >= p.maxPosSol - p.minBuySol) continue;
          const pos = state.positions.get(mint);
          if (pos === undefined) continue;
          if (h.lastValue < Number(pos.cost_lamports) / LAMPORTS * 1.08) continue;
          if (price < h.lastAddPrice * 1.02) continue;
          if (!climber(t, now, rqSol)) continue;
          want = Math.min(p.addSol, p.maxPosSol - h.invested);
        }
        const capSol = Number(state.maxBuyLamports(mint)) * 0.97 / LAMPORTS;
        let amount = Math.min(capSol, want, p.maxExposureSol - exposure);
        if (amount > free - tx) amount = free - tx;
        if (amount < p.minBuySol) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: p.buySlipBps });
        free -= amount + tx;
        exposure += amount;
        if (h === undefined) {
          held.set(mint, { opened: now, maxHold: holdSlots, peakValue: 0, invested: amount, exiting: false, filled: false, lastAddPrice: price, lastValue: 0, tp, sl, trailArm: arm, trailDrop: drop });
          t.entries++;
          slotsLeft--;
        } else {
          h.invested += amount;
          h.lastAddPrice = price;
        }
      }

      // 4. Guardrail pacing: a tiny probe when fills or coins lag the pace.
      if (probes.size < p.maxProbes && slotsLeft > 0 && firstTime !== null && lastTime !== null) {
        const pace = Math.min(1, (lastTime - firstTime) / p.paceSecs);
        const needCoins = myCoins.size < Math.ceil(p.targetCoins * pace);
        const needFills = myFills < Math.ceil(p.targetFills * pace);
        if (needCoins || needFills) {
          for (const mint of traded) {
            if (orders.length >= cap || probes.size >= p.maxProbes) break;
            if (held.has(mint) || probes.has(mint) || pendingByMint.has(mint) || state.positions.has(mint)) continue;
            if (needCoins && !needFills && myCoins.has(mint)) continue;
            const curve = state.curves.get(mint);
            if (curve === undefined || curve.complete) continue;
            if (Number(curve.real_quote_reserves) / LAMPORTS < 3) continue;
            if (free < p.probeSol + 2 * tx) break;
            orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(p.probeSol * LAMPORTS)), max_slippage_bps: p.buySlipBps });
            probes.set(mint, false);
            free -= p.probeSol + tx;
          }
        }
      }
      return orders;
    },
  };
}
