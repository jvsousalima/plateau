import { upgradePrice, type Economy, type PlayerType } from './economy.js';
import { Random } from './random.js';

export const PLAYING = 0;
/** Quit because of the economy: too long without being able to buy anything. */
export const QUIT_WAITING = 1;
/** Quit for any other reason. */
export const QUIT_OTHER = 2;
export const FINISHED = 3;

/** One row per player. Times are in seconds. */
export interface Outcomes {
  players: number;
  /** Stages plus the starting place. */
  places: number;
  /** [player * places + place]: time since joining, or Infinity. */
  reachedAt: Float32Array;
  /** Same layout, counting only the time spent playing. */
  playedAt: Float32Array;
  /** Longest wait between purchases in each place, or NaN if the player left before knowing. */
  longestWait: Float32Array;
  endedAt: Float32Array;
  ending: Uint8Array;
  /** Index into economy.players. */
  type: Uint8Array;
}

const DAY = 86400;
/** Protects the page from an economy where everything is practically free. */
const MAX_PURCHASES = 50_000;
/** How much people of the same type differ from each other. */
const SPREAD = { patience: 0.5, skill: 0.2, session: 0.4, gap: 0.35 };
const SAVE_FOR_STAGE = -1;

export function emptyOutcomes(economy: Economy, players: number): Outcomes {
  const places = economy.stages.length + 1;
  return {
    players,
    places,
    reachedAt: new Float32Array(players * places).fill(Infinity),
    playedAt: new Float32Array(players * places).fill(Infinity),
    longestWait: new Float32Array(players * places).fill(NaN),
    endedAt: new Float32Array(players),
    ending: new Uint8Array(players),
    type: new Uint8Array(players),
  };
}

/** Simulates players [first, first + count). The result does not depend on how they are split. */
export function simulate(economy: Economy, first: number, count: number): Outcomes {
  const out = emptyOutcomes(economy, count);
  const prices = economy.upgrades.map((upgrade) =>
    Float64Array.from({ length: upgrade.max }, (_, owned) => upgradePrice(upgrade, owned)),
  );
  const totalShare = economy.players.reduce((sum, type) => sum + type.share, 0);
  for (let i = 0; i < count; i++) simulatePlayer(economy, prices, totalShare, first + i, i, out);
  return out;
}

function pickType(types: PlayerType[], point: number): number {
  let left = point;
  for (let i = 0; i < types.length; i++) {
    left -= types[i]!.share;
    if (left < 0) return i;
  }
  return types.length - 1;
}

/**
 * Income is constant between purchases, so the simulation jumps from one
 * purchase to the next instead of counting second by second.
 */
function simulatePlayer(
  economy: Economy,
  prices: Float64Array[],
  totalShare: number,
  id: number,
  row: number,
  out: Outcomes,
): void {
  // Separate sources: changing a price does not change who the player is or when they show up.
  const traits = new Random(id * 3 + 1);
  const schedule = new Random(id * 3 + 2);
  const choices = new Random(id * 3 + 3);

  const typeIndex = pickType(economy.players, traits.next() * totalShare);
  const type = economy.players[typeIndex]!;
  const patience = traits.around(type.patienceMinutes * 60, SPREAD.patience);
  const skill = traits.around(1, SPREAD.skill);
  out.type[row] = typeIndex;

  const { stages, upgrades, offline } = economy;
  const horizon = economy.days * DAY;
  const base = row * out.places;
  const owned = new Array<number>(upgrades.length).fill(0);
  let stageAdd = 0;
  let stageMultiply = 1;
  let upgradeAdd = 0;
  let upgradeMultiply = 1;

  let place = 0;
  let now = 0;
  let played = 0;
  let balance = 0;
  let waited = 0;
  let longest = 0;
  let purchases = 0;

  const income = () => (economy.income + stageAdd + upgradeAdd) * stageMultiply * upgradeMultiply;

  /** What to save for next: the index of an upgrade, or SAVE_FOR_STAGE. */
  const choose = (): number => {
    const goal = stages[place]!.price;
    if (balance >= goal) return SAVE_FOR_STAGE;
    const plans = choices.next() < type.planning;
    const rate = income() * skill;
    let best = SAVE_FOR_STAGE;
    let bestScore = plans ? (goal - balance) / rate : goal;
    for (let i = 0; i < upgrades.length; i++) {
      const upgrade = upgrades[i]!;
      if (place < upgrade.from || owned[i]! >= upgrade.max) continue;
      const price = prices[i]![owned[i]!]!;
      let score = price;
      if (plans) {
        // Time to the next stage if this upgrade is bought on the way there.
        const next =
          (economy.income + stageAdd + upgradeAdd + (upgrade.add ?? 0)) *
          stageMultiply * upgradeMultiply * (upgrade.multiply ?? 1) * skill;
        score = Math.max(0, price - balance) / rate + (goal - Math.max(0, balance - price)) / next;
      }
      if (score < bestScore) {
        best = i;
        bestScore = score;
      }
    }
    return best;
  };

  const end = (ending: number) => {
    out.ending[row] = ending;
    out.endedAt[row] = now;
  };

  out.reachedAt[base] = 0;
  out.playedAt[base] = 0;

  for (;;) {
    let sessionLeft = schedule.around(type.sessionMinutes * 60, SPREAD.session);
    let target = choose();
    for (;;) {
      const price = target === SAVE_FOR_STAGE ? stages[place]!.price : prices[target]![owned[target]!]!;
      const rate = income() * skill;
      const need = Math.max(0, price - balance) / rate;
      const patienceLeft = Math.max(0, patience - waited);
      const step = Math.min(need, sessionLeft, patienceLeft, horizon - now);
      now += step;
      played += step;
      sessionLeft -= step;
      waited += step;
      balance += rate * step;

      if (step < need) {
        // The wait that was still ahead counts too: otherwise walls would look
        // shorter exactly because people quit in front of them.
        const fullWait = Math.max(longest, waited + need - step);
        if (now >= horizon) {
          out.longestWait[base + place] = fullWait;
          return end(PLAYING);
        }
        if (step === patienceLeft) {
          out.longestWait[base + place] = fullWait;
          return end(QUIT_WAITING);
        }
        break;
      }

      balance = Math.max(0, balance - price);
      longest = Math.max(longest, waited);
      waited = 0;
      if (target === SAVE_FOR_STAGE) {
        const stage = stages[place]!;
        out.longestWait[base + place] = longest;
        longest = 0;
        stageAdd += stage.add ?? 0;
        stageMultiply *= stage.multiply ?? 1;
        if (stage.reset) {
          balance = 0;
          owned.fill(0);
          upgradeAdd = 0;
          upgradeMultiply = 1;
        }
        place++;
        out.reachedAt[base + place] = now;
        out.playedAt[base + place] = played;
        if (place === stages.length) return end(FINISHED);
      } else {
        const upgrade = upgrades[target]!;
        owned[target]!++;
        upgradeAdd += upgrade.add ?? 0;
        upgradeMultiply *= upgrade.multiply ?? 1;
      }
      if (++purchases >= MAX_PURCHASES) return end(PLAYING);
      target = choose();
    }

    if (schedule.next() < type.leaves) return end(QUIT_OTHER);
    const gap = schedule.around(DAY / type.sessionsPerDay, SPREAD.gap);
    now += gap;
    if (now >= horizon) {
      now = horizon;
      return end(PLAYING);
    }
    balance += income() * offline.efficiency * Math.min(gap, offline.maxHours * 3600);
  }
}
