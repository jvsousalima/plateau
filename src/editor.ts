import { LIMITS, type Economy } from './engine/economy.js';
import { el } from './dom.js';
import { parseNumber, shortNumber } from './format.js';

interface Field {
  label: string;
  key: string;
  kind?: 'text' | 'check' | 'percent' | 'place';
  /** Optional numbers may be left blank. */
  optional?: boolean;
  min?: number;
  max?: number;
  whole?: boolean;
}

type Row = Record<string, unknown>;

const MAX = 1e30;

const STAGE_FIELDS: Field[] = [
  { label: 'Stage', key: 'name', kind: 'text' },
  { label: 'Price', key: 'price', min: 1, max: MAX },
  { label: 'Income added per second', key: 'add', optional: true, min: 0, max: MAX },
  { label: 'Income multiplied by', key: 'multiply', optional: true, min: 1, max: 1000 },
  { label: 'Resets upgrades', key: 'reset', kind: 'check' },
];

const UPGRADE_FIELDS: Field[] = [
  { label: 'Upgrade', key: 'name', kind: 'text' },
  { label: 'First price', key: 'price', min: 1, max: MAX },
  { label: 'Price grows by', key: 'growth', min: 1, max: 100 },
  { label: 'Levels', key: 'max', min: 1, max: LIMITS.levels, whole: true },
  { label: 'Income added per level', key: 'add', optional: true, min: 0, max: MAX },
  { label: 'Income multiplied per level', key: 'multiply', optional: true, min: 1, max: 1000 },
  { label: 'On sale from', key: 'from', kind: 'place' },
];

const PLAYER_FIELDS: Field[] = [
  { label: 'Type', key: 'name', kind: 'text' },
  { label: 'Share of the crowd', key: 'share', min: 0, max: 1000 },
  { label: 'Session, in minutes', key: 'sessionMinutes', min: 1, max: 600 },
  { label: 'Sessions per day', key: 'sessionsPerDay', min: 0.05, max: 24 },
  { label: 'Patience, in minutes', key: 'patienceMinutes', min: 0.5, max: 10000 },
  { label: 'Plans purchases', key: 'planning', kind: 'percent' },
  { label: 'Leaves after a session', key: 'leaves', kind: 'percent' },
];

/** The tables with every number of the economy. */
export class Editor {
  /** Rewrites each number, for when it changes outside the tables. */
  private inputs: (() => void)[] = [];

  constructor(private host: HTMLElement, private onChange: () => void) {}

  refresh(): void {
    for (const show of this.inputs) show();
  }

  render(economy: Economy): void {
    this.inputs = [];
    const stages = economy.stages as unknown as Row[];
    const upgrades = economy.upgrades as unknown as Row[];
    const players = economy.players as unknown as Row[];
    this.host.replaceChildren(
      this.section(economy, 'Stages', 'The main path, in order. Each one can raise income, and a rebirth also takes every upgrade back to zero.',
        STAGE_FIELDS, stages, 1, LIMITS.stages, 'Add stage', () => {
          const last = economy.stages.at(-1)!;
          return { ...last, name: `Stage ${stages.length + 1}`, price: Math.min(MAX, last.price * 3) };
        }),
      this.section(economy, 'Upgrades', 'Bought level by level. A growth of 1.12 makes each level 12% more expensive than the last.',
        UPGRADE_FIELDS, upgrades, 0, LIMITS.upgrades, 'Add upgrade', () => ({
          name: `Upgrade ${upgrades.length + 1}`, price: 100, growth: 1.12, max: 50, from: 0, add: 1,
        })),
      this.section(economy, 'Players', 'Who is in the crowd. These are assumptions: replace them with what your analytics say.',
        PLAYER_FIELDS, players, 1, LIMITS.players, 'Add type', () => ({ ...players.at(-1)!, name: `Type ${players.length + 1}` })),
      this.rules(economy),
    );
  }

  private section(
    economy: Economy, title: string, help: string, fields: Field[], rows: Row[],
    min: number, max: number, addLabel: string, create: () => Row,
  ): HTMLElement {
    const changeRows = (change: () => void) => {
      change();
      for (const upgrade of economy.upgrades) upgrade.from = Math.min(upgrade.from, economy.stages.length);
      this.render(economy);
      this.onChange();
    };
    return el('section', {},
      el('h2', {}, title),
      el('p', {}, help),
      el('div', { class: 'scroll' },
        el('table', {},
          el('thead', {}, el('tr', {}, ...fields.map(({ label }) => el('th', { scope: 'col' }, label)), el('td', {}))),
          el('tbody', {}, ...rows.map((row, index) =>
            el('tr', {},
              ...fields.map((field) => el('td', {}, this.input(economy, field, row, `${field.label}, ${String(row.name)}`))),
              el('td', {}, el('button', {
                type: 'button', class: 'quiet', 'aria-label': `Remove ${String(row.name)}`, disabled: rows.length <= min,
                click: () => changeRows(() => rows.splice(index, 1)),
              }, 'Remove')),
            ))),
        ),
      ),
      el('button', {
        type: 'button', class: 'secondary', disabled: rows.length >= max,
        click: () => changeRows(() => rows.push(create())),
      }, addLabel),
    );
  }

  private rules(economy: Economy): HTMLElement {
    const general = economy as unknown as Row;
    const offline = economy.offline as unknown as Row;
    const field = (label: string, row: Row, options: Omit<Field, 'label'>) =>
      el('label', { class: 'rule' }, el('span', {}, label), this.input(economy, { label, ...options }, row, label));
    return el('section', {},
      el('h2', {}, 'Rules'),
      el('div', { class: 'rules' },
        field('Economy', general, { key: 'name', kind: 'text' }),
        field('Currency', general, { key: 'currency', kind: 'text' }),
        field('Starting place', general, { key: 'start', kind: 'text' }),
        field('Starting income per second', general, { key: 'income', min: 0.001, max: MAX }),
        field('Offline income', offline, { key: 'efficiency', kind: 'percent' }),
        field('Offline hours that count', offline, { key: 'maxHours', min: 0, max: 720 }),
        field('Days to simulate', general, { key: 'days', min: 1, max: LIMITS.days }),
      ),
    );
  }

  private input(economy: Economy, field: Field, row: Row, label: string): HTMLElement {
    const commit = (value: unknown) => {
      if (value === undefined || value === false) delete row[field.key];
      else row[field.key] = value;
      this.onChange();
    };
    if (field.kind === 'check') {
      const box = el('input', { type: 'checkbox', 'aria-label': label });
      box.checked = row[field.key] === true;
      box.addEventListener('change', () => commit(box.checked));
      return box;
    }
    if (field.kind === 'place') {
      const select = el('select', { 'aria-label': label },
        ...[economy.start, ...economy.stages.map((stage) => stage.name)].map((name, i) => el('option', { value: i }, name)));
      select.value = String(row[field.key]);
      select.addEventListener('change', () => commit(Number(select.value)));
      return select;
    }

    const text = () => {
      const value = row[field.key];
      if (value === undefined) return '';
      if (field.kind === 'text') return String(value);
      if (field.kind === 'percent') return `${Number((Number(value) * 100).toFixed(1))}%`;
      // Never shows a rounded number, because leaving the field would save it.
      return parseNumber(shortNumber(Number(value))) === value ? shortNumber(Number(value)) : String(value);
    };
    const input = el('input', {
      type: 'text', 'aria-label': label, class: field.kind === 'text' ? 'name' : 'number',
      maxlength: field.kind === 'text' ? 40 : 24, autocomplete: 'off', spellcheck: 'false',
    });
    const show = () => {
      input.value = text();
    };
    show();
    this.inputs.push(show);
    input.addEventListener('change', () => {
      const typed = input.value.trim();
      if (field.kind === 'text') {
        if (typed) commit(typed);
      } else if (!typed && field.optional) {
        commit(undefined);
      } else {
        const isPercent = field.kind === 'percent';
        const value = parseNumber(typed.replace(/%$/, '')) / (isPercent ? 100 : 1);
        const [min, max] = isPercent ? [0, 1] : [field.min!, field.max!];
        if (!Number.isNaN(value)) commit(Math.min(max, Math.max(min, field.whole ? Math.round(value) : value)));
      }
      show();
    });
    return input;
  }
}
