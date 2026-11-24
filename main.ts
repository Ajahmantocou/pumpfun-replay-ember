// Ember — a pump.fun replay paper bot.
//
// Entry point, run by the grader as `node /bot/main.ts` (Node 22, TypeScript
// run as-is, no build, no install, zero dependencies). All decisions live in
// strategy.ts; the wire protocol lives in the vendored kit SDK. See README.md
// for the strategy, the dev-window results, and how to grade locally.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy } from './strategy.ts';

await runBot(createStrategy());
