import type { Economy, PlayerType } from './engine/economy.js';
import { t } from './language.js';

/** Starting assumptions, meant to be replaced with the numbers of a real game. */
const PLAYERS: PlayerType[] = [
  { name: 'Casual', share: 60, sessionMinutes: 14, sessionsPerDay: 1, patienceMinutes: 8, planning: 0.2, leaves: 0.1 },
  { name: 'Regular', share: 30, sessionMinutes: 28, sessionsPerDay: 1.6, patienceMinutes: 15, planning: 0.55, leaves: 0.05 },
  { name: 'Dedicated', share: 10, sessionMinutes: 60, sessionsPerDay: 2.5, patienceMinutes: 30, planning: 0.9, leaves: 0.02 },
];

const players = () => PLAYERS.map((type) => ({ ...type }));

const petIslands: Economy = {
  name: 'Pet islands',
  currency: 'Coins',
  start: 'Meadow',
  income: 2,
  offline: { efficiency: 0.25, maxHours: 8 },
  days: 14,
  stages: [
    { name: 'Forest', price: 1_000, multiply: 1.5 },
    { name: 'Beach', price: 17_000, multiply: 1.5 },
    { name: 'Desert', price: 200_000, multiply: 1.5 },
    { name: 'Tundra', price: 820_000, multiply: 1.5 },
    { name: 'Volcano', price: 22_000_000, multiply: 1.5 },
    { name: 'Candyland', price: 30_000_000, multiply: 1.5 },
    { name: 'Moon', price: 90_000_000, multiply: 1.5 },
    { name: 'Galaxy', price: 250_000_000, multiply: 1.5 },
  ],
  upgrades: [
    { name: 'Coin value', price: 15, growth: 1.1, max: 150, from: 0, add: 0.5 },
    { name: 'Common pet', price: 120, growth: 1.12, max: 80, from: 0, add: 3 },
    { name: 'Rare pet', price: 2_000, growth: 1.12, max: 80, from: 2, add: 16 },
    { name: 'Epic pet', price: 20_000, growth: 1.12, max: 80, from: 4, add: 70 },
    { name: 'Legendary pet', price: 150_000, growth: 1.12, max: 80, from: 6, add: 260 },
  ],
  players: players(),
};

const pizzaTycoon: Economy = {
  name: 'Pizza tycoon',
  currency: 'Cash',
  start: 'Empty lot',
  income: 1,
  offline: { efficiency: 0, maxHours: 0 },
  days: 7,
  stages: [
    { name: 'Counter', price: 30, add: 2 },
    { name: 'Oven', price: 160, add: 4 },
    { name: 'Tables', price: 550, add: 9 },
    { name: 'Second oven', price: 1_700, add: 20 },
    { name: 'Delivery', price: 4_600, add: 28 },
    { name: 'Second floor', price: 39_000, add: 90 },
    { name: 'Drive-thru', price: 45_000, add: 130 },
    { name: 'Franchise', price: 90_000, add: 400 },
  ],
  upgrades: [],
  players: players(),
};

const rebirthRace: Economy = {
  name: 'Rebirth race',
  currency: 'Speed',
  start: 'First run',
  income: 5,
  offline: { efficiency: 0.1, maxHours: 4 },
  days: 14,
  stages: Array.from({ length: 8 }, (_, index) => ({
    name: `Rebirth ${index + 1}`,
    price: [6_000, 24_000, 96_000, 380_000, 1_500_000, 6_100_000, 25_000_000, 98_000_000][index]!,
    multiply: 1.5,
    reset: true,
  })),
  upgrades: [
    { name: 'Shoes', price: 25, growth: 1.12, max: 150, from: 0, add: 1.5 },
    { name: 'Treadmill', price: 500, growth: 1.14, max: 100, from: 0, add: 12 },
    { name: 'Trail', price: 6_000, growth: 1.16, max: 80, from: 1, add: 60 },
  ],
  players: players(),
};

export const EXAMPLES: Economy[] = [petIslands, pizzaTycoon, rebirthRace];

/** The names of the examples in Portuguese. The ones that are missing are the same in both. */
const NAMES: [string, string][] = [
  ['Pet islands', 'Ilhas dos pets'], ['Coins', 'Moedas'], ['Meadow', 'Campina'], ['Forest', 'Floresta'], ['Beach', 'Praia'],
  ['Desert', 'Deserto'], ['Volcano', 'Vulcão'], ['Candyland', 'Terra dos doces'], ['Moon', 'Lua'], ['Galaxy', 'Galáxia'],
  ['Coin value', 'Valor da moeda'], ['Common pet', 'Pet comum'], ['Rare pet', 'Pet raro'], ['Epic pet', 'Pet épico'],
  ['Legendary pet', 'Pet lendário'], ['Pizza tycoon', 'Tycoon de pizza'], ['Cash', 'Dinheiro'], ['Empty lot', 'Terreno vazio'],
  ['Counter', 'Balcão'], ['Oven', 'Forno'], ['Tables', 'Mesas'], ['Second oven', 'Segundo forno'], ['Delivery', 'Entrega'],
  ['Second floor', 'Segundo andar'], ['Franchise', 'Franquia'], ['Rebirth race', 'Corrida de rebirths'], ['Speed', 'Velocidade'],
  ['First run', 'Primeira corrida'], ['Shoes', 'Tênis'], ['Treadmill', 'Esteira'], ['Trail', 'Rastro'], ['Dedicated', 'Dedicado'],
];

/** A copy with the names of the examples in the language in use. Names that somebody typed stay as they are. */
export function translated(economy: Economy): Economy {
  const names = new Map(NAMES.map(([en, pt]) => t([pt, en], [en, pt])));
  const name = (text: string): string => names.get(text) ?? text;
  const rename = <T extends { name: string }>(list: T[]): T[] => list.map((one) => ({ ...one, name: name(one.name) }));
  return {
    ...economy,
    name: name(economy.name),
    currency: name(economy.currency),
    start: name(economy.start),
    offline: { ...economy.offline },
    stages: rename(economy.stages),
    upgrades: rename(economy.upgrades),
    players: rename(economy.players),
  };
}
