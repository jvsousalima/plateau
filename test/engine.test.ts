import { describe, expect, it } from 'vitest';
import { analyze, WALL_RATE } from '../src/engine/analyze.js';
import { parseEconomy, upgradePrice, type Economy, type PlayerType } from '../src/engine/economy.js';
import { Random } from '../src/engine/random.js';
import { FINISHED, PLAYING, QUIT_OTHER, QUIT_WAITING, simulate } from '../src/engine/simulate.js';
import { roundPrice, smooth } from '../src/engine/smooth.js';
import { EXAMPLES } from '../src/examples.js';

const PATIENT: PlayerType = {
  name: 'Patient', share: 1, sessionMinutes: 600, sessionsPerDay: 1, patienceMinutes: 10000, planning: 1, leaves: 0,
};

function economy(changes: Partial<Economy> = {}): Economy {
  return {
    name: 'Test', currency: 'Coins', start: 'Start', income: 10,
    offline: { efficiency: 0, maxHours: 0 }, days: 30,
    stages: [{ name: 'A', price: 6000 }], upgrades: [], players: [PATIENT],
    ...changes,
  };
}

const median = (values: ArrayLike<number>) => Array.from(values).sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const column = (values: Float32Array, places: number, place: number) =>
  Array.from({ length: values.length / places }, (_, player) => values[player * places + place]!);

describe('simulation', () => {
  it('takes price divided by income to reach a stage', () => {
    const out = simulate(economy(), 0, 2001);
    expect(out.ending.every((ending) => ending === FINISHED)).toBe(true);
    expect(median(column(out.playedAt, 2, 1)) / 600).toBeCloseTo(1, 1);
  });

  it('gives each player the same result no matter how the crowd is split', () => {
    const [pets] = EXAMPLES as [Economy];
    const whole = simulate(pets, 0, 60);
    const part = simulate(pets, 40, 20);
    expect(part.reachedAt).toEqual(whole.reachedAt.slice(40 * whole.places));
    expect(part.ending).toEqual(whole.ending.slice(40));
  });

  it('does not change what happens before the price that changed', () => {
    const [pets] = EXAMPLES as [Economy];
    const pricier = structuredClone(pets);
    pricier.stages[5]!.price *= 10;
    pricier.players.forEach((type) => (type.planning = 0));
    const same = structuredClone(pricier);
    same.stages[5]!.price *= 10;
    const [a, b] = [simulate(pricier, 0, 300), simulate(same, 0, 300)];
    expect(column(a.reachedAt, a.places, 5)).toEqual(column(b.reachedAt, b.places, 5));
  });

  it('makes a planner buy an upgrade that pays for itself, and skip one that does not', () => {
    const upgrade = { name: 'U', price: 600, growth: 1, max: 1, from: 0 };
    const good = simulate(economy({ upgrades: [{ ...upgrade, add: 10 }] }), 0, 501);
    const useless = simulate(economy({ upgrades: [{ ...upgrade, add: 0.1 }] }), 0, 501);
    // 60 s saving at 10/s, then 300 s at 20/s; without the upgrade, 600 s.
    expect(median(column(good.playedAt, 2, 1)) / 360).toBeCloseTo(1, 1);
    expect(median(column(useless.playedAt, 2, 1)) / 600).toBeCloseTo(1, 1);
  });

  it('loses upgrades on a rebirth but keeps its multiplier', () => {
    const out = simulate(
      economy({
        stages: [{ name: 'R1', price: 6000, multiply: 2, reset: true }, { name: 'R2', price: 6000 }],
        upgrades: [{ name: 'U', price: 600, growth: 1, max: 1, from: 0, add: 10 }],
      }), 0, 1001,
    );
    const second = column(out.playedAt, 3, 2).map((time, i) => time - column(out.playedAt, 3, 1)[i]!);
    // Everything takes half as long: 30 s saving, then 150 s.
    expect(median(second) / 180).toBeCloseTo(1, 1);
  });

  it('pays offline income up to the cap', () => {
    const short = { ...PATIENT, sessionMinutes: 1, sessionsPerDay: 1 };
    const out = simulate(
      economy({ income: 1, stages: [{ name: 'A', price: 1800 }], offline: { efficiency: 0.5, maxHours: 1 }, players: [short] }),
      0, 1001,
    );
    // Each day off pays 1800 at most: everyone gets there on the second session.
    const played = column(out.playedAt, 2, 1);
    expect(played.every((time) => time < 600)).toBe(true);
    expect(median(column(out.reachedAt, 2, 1))).toBeGreaterThan(40000);
  });

  it('separates quitting over the wait from leaving for other reasons', () => {
    const wall = economy({ days: 3, stages: [{ name: 'A', price: 1e12 }] });
    const impatient = simulate({ ...wall, players: [{ ...PATIENT, patienceMinutes: 5 }] }, 0, 200);
    const busy = simulate({ ...wall, players: [{ ...PATIENT, leaves: 1 }] }, 0, 200);
    const loyal = simulate(wall, 0, 200);
    expect(impatient.ending.every((ending) => ending === QUIT_WAITING)).toBe(true);
    expect(median(impatient.endedAt) / 300).toBeCloseTo(1, 0);
    expect(busy.ending.every((ending) => ending === QUIT_OTHER)).toBe(true);
    expect(loyal.ending.every((ending) => ending === PLAYING)).toBe(true);
    expect(loyal.endedAt.every((time) => time === 3 * 86400)).toBe(true);
  });

  it('measures the whole wait, even for those who quit halfway', () => {
    const out = simulate(economy({ players: [{ ...PATIENT, patienceMinutes: 2 }] }), 0, 1001);
    expect(out.ending.filter((ending) => ending === QUIT_WAITING).length).toBeGreaterThan(900);
    expect(median(column(out.longestWait, 2, 0)) / 600).toBeCloseTo(1, 1);
  });
});

describe('random players', () => {
  it('spread around the median', () => {
    const random = new Random(1);
    const values = Array.from({ length: 20001 }, () => random.around(10, 0.5));
    expect(median(values)).toBeCloseTo(10, 0);
    expect(Math.min(...values)).toBeGreaterThan(0);
  });
});

describe('report', () => {
  it('accounts for every player', () => {
    for (const example of EXAMPLES) {
      const out = simulate(example, 0, 2000);
      const report = analyze(example, out);
      const still = out.ending.filter((ending) => ending === PLAYING).length;
      expect(report.finished + report.quitWaiting + report.quitOther + still).toBe(2000);
      expect(report.places.reduce((sum, place) => sum + place.quitWaiting, 0)).toBe(report.quitWaiting);
      report.places.slice(1).forEach((place, i) => {
        expect(place.arrived).toBeLessThanOrEqual(report.places[i]!.arrived);
      });
    }
  });

  it('points at the stage priced out of reach', () => {
    const example = structuredClone(EXAMPLES[1]!);
    example.stages[2]!.price *= 40;
    expect(analyze(example, simulate(example, 0, 1000)).wall).toBe(2);
  });
});

describe('smoothing', () => {
  it.each(EXAMPLES.map((example) => [example.name, example] as const))('removes the walls of %s', (_, example) => {
    const before = analyze(example, simulate(example, 0, 2000));
    const fixed = smooth(example);
    const after = analyze(fixed, simulate(fixed, 0, 2000));
    expect(before.wall).not.toBeNull();
    expect(after.wall).toBeNull();
    expect(after.places.every((place) => place.quitRate < WALL_RATE)).toBe(true);
    expect(after.finished).toBeGreaterThan(before.finished * 1.3);
    fixed.stages.forEach((stage, i) => expect(stage.price).toBeLessThanOrEqual(example.stages[i]!.price));
  });

  it('rounds prices to something readable', () => {
    expect([3.4, 12, 1234, 98765].map(roundPrice)).toEqual([3, 12, 1200, 99000]);
  });
});

describe('reading an economy', () => {
  it('accepts the examples and drops unknown fields', () => {
    for (const example of EXAMPLES) {
      expect(parseEconomy({ ...JSON.parse(JSON.stringify(example)), extra: 1 })).toEqual(example);
    }
  });

  it('says what is wrong', () => {
    const bad = (change: (value: any) => void) => () => {
      const value = JSON.parse(JSON.stringify(EXAMPLES[0]));
      change(value);
      parseEconomy(value);
    };
    expect(bad((v) => (v.stages[0].price = 'x'))).toThrow('Forest: price must be a number');
    expect(bad((v) => (v.stages = []))).toThrow('Stages: expected 1 to 24 items.');
    expect(bad((v) => (v.upgrades[0].growth = 0.5))).toThrow('Coin value: price growth');
    expect(bad((v) => v.players.forEach((type: any) => (type.share = 0)))).toThrow('share above 0');
    expect(() => parseEconomy(null)).toThrow('The economy is missing.');
  });

  it('computes upgrade prices like the exported Luau', () => {
    expect(upgradePrice(EXAMPLES[0]!.upgrades[0]!, 10)).toBe(Math.floor(15 * 1.1 ** 10));
  });
});
