/** What a purchase does to income: adds coins per second, or multiplies everything. */
export interface Effect {
  add?: number;
  multiply?: number;
}

/** A step of the main path: an area, a tycoon button, a rebirth, a level. */
export interface Stage extends Effect {
  name: string;
  price: number;
  /** Rebirth: the balance and every upgrade go back to zero. */
  reset?: boolean;
}

/** Something bought many times, each level more expensive than the last. */
export interface Upgrade extends Effect {
  name: string;
  /** Price of the first level. */
  price: number;
  growth: number;
  max: number;
  /** How many stages must be unlocked before it goes on sale. */
  from: number;
}

export interface PlayerType {
  name: string;
  /** Weight in the crowd. Does not need to add up to 100. */
  share: number;
  sessionMinutes: number;
  sessionsPerDay: number;
  /** Minutes of play without buying anything before giving up. */
  patienceMinutes: number;
  /** 0 = buys whatever is cheapest, 1 = always takes the fastest way forward. */
  planning: number;
  /** Chance of never coming back after a session, for reasons outside the economy. */
  leaves: number;
}

export interface Economy {
  name: string;
  currency: string;
  /** Name of the place where everyone starts. */
  start: string;
  /** Coins per second before buying anything. */
  income: number;
  offline: { efficiency: number; maxHours: number };
  days: number;
  stages: Stage[];
  upgrades: Upgrade[];
  players: PlayerType[];
}

export const LIMITS = { stages: 24, upgrades: 24, players: 6, levels: 1000, days: 60 };

export const upgradePrice = (upgrade: Upgrade, owned: number): number =>
  Math.floor(upgrade.price * upgrade.growth ** owned);

type Fields = Record<string, unknown>;

function fail(message: string): never {
  throw new Error(message);
}

function object(value: unknown, where: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(`${where} is missing.`);
  return value as Fields;
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(`${where} needs a name.`);
  return value.trim().slice(0, 40);
}

function number(value: unknown, where: string, min: number, max: number): number {
  if (typeof value !== 'number' || !(value >= min && value <= max)) {
    fail(`${where} must be a number from ${min} to ${max}.`);
  }
  return value;
}

function list(value: unknown, where: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    fail(`${where}: expected ${min} to ${max} items.`);
  }
  return value;
}

function effect(fields: Fields, where: string): Effect {
  return {
    ...(fields.add !== undefined && { add: number(fields.add, `${where}: income added`, 0, 1e30) }),
    ...(fields.multiply !== undefined && {
      multiply: number(fields.multiply, `${where}: income multiplier`, 1, 1000),
    }),
  };
}

/** Checks data that came from a link or a file, and keeps only the known fields. */
export function parseEconomy(value: unknown): Economy {
  const fields = object(value, 'The economy');
  const offline = object(fields.offline, 'Offline income');
  const stages = list(fields.stages, 'Stages', 1, LIMITS.stages).map((item): Stage => {
    const stage = object(item, 'A stage');
    const name = text(stage.name, 'A stage');
    return {
      name,
      price: number(stage.price, `${name}: price`, 1, 1e30),
      ...effect(stage, name),
      ...(stage.reset === true && { reset: true }),
    };
  });
  const players = list(fields.players, 'Player types', 1, LIMITS.players).map((item): PlayerType => {
    const type = object(item, 'A player type');
    const name = text(type.name, 'A player type');
    return {
      name,
      share: number(type.share, `${name}: share`, 0, 1000),
      sessionMinutes: number(type.sessionMinutes, `${name}: session length`, 1, 600),
      sessionsPerDay: number(type.sessionsPerDay, `${name}: sessions per day`, 0.05, 24),
      patienceMinutes: number(type.patienceMinutes, `${name}: patience`, 0.5, 10000),
      planning: number(type.planning, `${name}: planning`, 0, 1),
      leaves: number(type.leaves, `${name}: chance of leaving`, 0, 1),
    };
  });
  if (!players.some((type) => type.share > 0)) fail('At least one player type needs a share above 0.');

  return {
    name: text(fields.name, 'The economy'),
    currency: text(fields.currency, 'The currency'),
    start: text(fields.start, 'The starting place'),
    income: number(fields.income, 'Starting income', 0.001, 1e30),
    offline: {
      efficiency: number(offline.efficiency, 'Offline efficiency', 0, 1),
      maxHours: number(offline.maxHours, 'Offline hours', 0, 720),
    },
    days: number(fields.days, 'Days', 1, LIMITS.days),
    stages,
    upgrades: list(fields.upgrades, 'Upgrades', 0, LIMITS.upgrades).map((item): Upgrade => {
      const upgrade = object(item, 'An upgrade');
      const name = text(upgrade.name, 'An upgrade');
      return {
        name,
        price: number(upgrade.price, `${name}: first price`, 1, 1e30),
        growth: number(upgrade.growth, `${name}: price growth`, 1, 100),
        max: Math.floor(number(upgrade.max, `${name}: levels`, 1, LIMITS.levels)),
        from: Math.floor(number(upgrade.from, `${name}: available from`, 0, stages.length)),
        ...effect(upgrade, name),
      };
    }),
    players,
  };
}
