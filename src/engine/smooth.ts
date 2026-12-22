import { analyze } from './analyze.js';
import type { Economy } from './economy.js';
import { simulate } from './simulate.js';

/** Quitting below this share in every place is good enough. */
const TARGET_RATE = 0.06;
const PLAYERS = 1500;
const MAX_ROUNDS = 40;
const MIN_SAMPLE = 20;

/** Prices players can read: two significant digits. */
export function roundPrice(price: number): number {
  if (price < 10) return Math.max(1, Math.round(price));
  const unit = 10 ** (Math.floor(Math.log10(price)) - 1);
  return Math.round(price / unit) * unit;
}

/**
 * Lowers stage prices, a little at a time, until few people quit waiting in
 * front of them. Works from the start of the game onwards, because arriving
 * earlier at a place changes how much each player brings along.
 */
export function smooth(economy: Economy): Economy {
  const stages = economy.stages.map((stage) => ({ ...stage }));
  const result = { ...economy, stages };
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { places } = analyze(result, simulate(result, 0, PLAYERS));
    const worst = places.findIndex(
      (place, index) => index < stages.length && place.arrived >= MIN_SAMPLE && place.quitRate > TARGET_RATE,
    );
    if (worst === -1) break;
    const stage = stages[worst]!;
    // The further from the target, the bigger the step.
    const cut = Math.min(0.5, 0.08 + (places[worst]!.quitRate - TARGET_RATE) * 0.8);
    const price = roundPrice(stage.price * (1 - cut));
    if (price >= stage.price) break;
    stage.price = price;
  }
  return result;
}
