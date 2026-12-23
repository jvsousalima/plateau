import { local, t } from '../language.js';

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
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(t(`${where} is missing.`, `${where}: está faltando.`));
  return value as Fields;
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(t(`${where} needs a name.`, `${where}: falta o nome.`));
  return value.trim().slice(0, 40);
}

function number(value: unknown, where: string, min: number, max: number): number {
  if (typeof value !== 'number' || !(value >= min && value <= max)) {
    fail(t(`${where} must be a number from ${min} to ${max}.`, `${where}: precisa ser um número de ${local(String(min))} a ${max}.`));
  }
  return value;
}

function list(value: unknown, where: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    fail(t(`${where}: expected ${min} to ${max} items.`, `${where}: precisa ter de ${min} a ${max} itens.`));
  }
  return value;
}

function effect(fields: Fields, where: string): Effect {
  return {
    ...(fields.add !== undefined && { add: number(fields.add, `${where}: ${t('income added', 'renda somada')}`, 0, 1e30) }),
    ...(fields.multiply !== undefined && {
      multiply: number(fields.multiply, `${where}: ${t('income multiplier', 'multiplicador de renda')}`, 1, 1000),
    }),
  };
}

/** Checks data that came from a link or a file, and keeps only the known fields. */
export function parseEconomy(value: unknown): Economy {
  const fields = object(value, t('The economy', 'Economia'));
  const offline = object(fields.offline, t('Offline income', 'Renda offline'));
  const stages = list(fields.stages, t('Stages', 'Fases'), 1, LIMITS.stages).map((item): Stage => {
    const stage = object(item, t('A stage', 'Fase'));
    const name = text(stage.name, t('A stage', 'Fase'));
    return {
      name,
      price: number(stage.price, `${name}: ${t('price', 'preço')}`, 1, 1e30),
      ...effect(stage, name),
      ...(stage.reset === true && { reset: true }),
    };
  });
  const players = list(fields.players, t('Player types', 'Tipos de jogador'), 1, LIMITS.players).map((item): PlayerType => {
    const type = object(item, t('A player type', 'Tipo de jogador'));
    const name = text(type.name, t('A player type', 'Tipo de jogador'));
    return {
      name,
      share: number(type.share, `${name}: ${t('share', 'parte da multidão')}`, 0, 1000),
      sessionMinutes: number(type.sessionMinutes, `${name}: ${t('session length', 'duração da sessão')}`, 1, 600),
      sessionsPerDay: number(type.sessionsPerDay, `${name}: ${t('sessions per day', 'sessões por dia')}`, 0.05, 24),
      patienceMinutes: number(type.patienceMinutes, `${name}: ${t('patience', 'paciência')}`, 0.5, 10000),
      planning: number(type.planning, `${name}: ${t('planning', 'planejamento')}`, 0, 1),
      leaves: number(type.leaves, `${name}: ${t('chance of leaving', 'chance de sair')}`, 0, 1),
    };
  });
  if (!players.some((type) => type.share > 0)) fail(t('At least one player type needs a share above 0.', 'Pelo menos um tipo de jogador precisa de uma parte acima de 0.'));

  return {
    name: text(fields.name, t('The economy', 'Economia')),
    currency: text(fields.currency, t('The currency', 'Moeda')),
    start: text(fields.start, t('The starting place', 'Lugar inicial')),
    income: number(fields.income, t('Starting income', 'Renda inicial'), 0.001, 1e30),
    offline: {
      efficiency: number(offline.efficiency, t('Offline efficiency', 'Eficiência offline'), 0, 1),
      maxHours: number(offline.maxHours, t('Offline hours', 'Horas offline'), 0, 720),
    },
    days: number(fields.days, t('Days', 'Dias'), 1, LIMITS.days),
    stages,
    upgrades: list(fields.upgrades, t('Upgrades', 'Melhorias'), 0, LIMITS.upgrades).map((item): Upgrade => {
      const upgrade = object(item, t('An upgrade', 'Melhoria'));
      const name = text(upgrade.name, t('An upgrade', 'Melhoria'));
      return {
        name,
        price: number(upgrade.price, `${name}: ${t('first price', 'primeiro preço')}`, 1, 1e30),
        growth: number(upgrade.growth, `${name}: ${t('price growth', 'crescimento do preço')}`, 1, 100),
        max: Math.floor(number(upgrade.max, `${name}: ${t('levels', 'níveis')}`, 1, LIMITS.levels)),
        from: Math.floor(number(upgrade.from, `${name}: ${t('available from', 'à venda a partir de')}`, 0, stages.length)),
        ...effect(upgrade, name),
      };
    }),
    players,
  };
}
