import { afterEach, expect, it } from 'vitest';
import { parseEconomy } from '../src/engine/economy.js';
import { EXAMPLES, translated } from '../src/examples.js';
import { count, duration, parseNumber, shortNumber } from '../src/format.js';
import { speak } from '../src/language.js';

afterEach(() => speak('en'));

it('translates the names of the examples and nothing that somebody typed or changed', () => {
  const mine = structuredClone(EXAMPLES[0]!);
  mine.stages[0]!.name = 'My castle';
  mine.stages[1]!.price = 1234;
  speak('pt');
  const there = translated(mine);
  expect(there.stages.map((stage) => stage.name).slice(0, 4)).toEqual(['My castle', 'Praia', 'Deserto', 'Tundra']);
  expect(there.stages[1]!.price).toBe(1234);
  expect(mine.name).toBe('Pet islands');
  speak('en');
  expect(translated(there)).toEqual(mine);
  expect(EXAMPLES.map(translated)).toEqual(EXAMPLES);
});

it('writes and reads numbers the Brazilian way', () => {
  speak('pt');
  expect([shortNumber(1_234_567), shortNumber(2.5), count(5000), duration(3600 * 5.25), duration(86400 * 3)]).toEqual(['1,23M', '2,5', '5.000', '5,3 h', '3 dias']);
  expect(['1,5M', '1.5M', '2.000', '2.000,5', '0.125', '1.234.567', '3e7'].map(parseNumber)).toEqual([1.5e6, 1.5e6, 2000, 2000.5, 0.125, 1_234_567, 3e7]);
  for (const value of [0.05, 1.12, 15, 999, 17_000, 22_000_000]) expect(parseNumber(shortNumber(value))).toBe(value);
  expect(() => parseEconomy({})).toThrow('Renda offline: está faltando.');
});
