import { LIMITS, type Economy } from './engine/economy.js';
import { el } from './dom.js';
import { parseNumber, shortNumber } from './format.js';
import { local, t } from './language.js';

interface Field {
  /** In English and in Portuguese. */
  label: [string, string];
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
  { label: ['Stage', 'Fase'], key: 'name', kind: 'text' },
  { label: ['Price', 'Preço'], key: 'price', min: 1, max: MAX },
  { label: ['Income added per second', 'Renda somada por segundo'], key: 'add', optional: true, min: 0, max: MAX },
  { label: ['Income multiplied by', 'Renda multiplicada por'], key: 'multiply', optional: true, min: 1, max: 1000 },
  { label: ['Resets upgrades', 'Zera as melhorias'], key: 'reset', kind: 'check' },
];

const UPGRADE_FIELDS: Field[] = [
  { label: ['Upgrade', 'Melhoria'], key: 'name', kind: 'text' },
  { label: ['First price', 'Primeiro preço'], key: 'price', min: 1, max: MAX },
  { label: ['Price grows by', 'Preço cresce'], key: 'growth', min: 1, max: 100 },
  { label: ['Levels', 'Níveis'], key: 'max', min: 1, max: LIMITS.levels, whole: true },
  { label: ['Income added per level', 'Renda somada por nível'], key: 'add', optional: true, min: 0, max: MAX },
  { label: ['Income multiplied per level', 'Renda multiplicada por nível'], key: 'multiply', optional: true, min: 1, max: 1000 },
  { label: ['On sale from', 'À venda a partir de'], key: 'from', kind: 'place' },
];

const PLAYER_FIELDS: Field[] = [
  { label: ['Type', 'Tipo'], key: 'name', kind: 'text' },
  { label: ['Share of the crowd', 'Parte da multidão'], key: 'share', min: 0, max: 1000 },
  { label: ['Session, in minutes', 'Sessão, em minutos'], key: 'sessionMinutes', min: 1, max: 600 },
  { label: ['Sessions per day', 'Sessões por dia'], key: 'sessionsPerDay', min: 0.05, max: 24 },
  { label: ['Patience, in minutes', 'Paciência, em minutos'], key: 'patienceMinutes', min: 0.5, max: 10000 },
  { label: ['Plans purchases', 'Planeja as compras'], key: 'planning', kind: 'percent' },
  { label: ['Leaves after a session', 'Sai depois de uma sessão'], key: 'leaves', kind: 'percent' },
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
      this.section(economy, t('Stages', 'Fases'),
        t('The main path, in order. Each one can raise income, and a rebirth also takes every upgrade back to zero.', 'O caminho principal, em ordem. Cada uma pode aumentar a renda, e um rebirth também zera todas as melhorias.'),
        STAGE_FIELDS, stages, 1, LIMITS.stages, t('Add stage', 'Adicionar fase'), () => {
          const last = economy.stages.at(-1)!;
          return { ...last, name: `${t('Stage', 'Fase')} ${stages.length + 1}`, price: Math.min(MAX, last.price * 3) };
        }),
      this.section(economy, t('Upgrades', 'Melhorias'),
        t('Bought level by level. A growth of 1.12 makes each level 12% more expensive than the last.', 'Compradas nível a nível. Um crescimento de 1,12 deixa cada nível 12% mais caro que o anterior.'),
        UPGRADE_FIELDS, upgrades, 0, LIMITS.upgrades, t('Add upgrade', 'Adicionar melhoria'), () => ({
          name: `${t('Upgrade', 'Melhoria')} ${upgrades.length + 1}`, price: 100, growth: 1.12, max: 50, from: 0, add: 1,
        })),
      this.section(economy, t('Players', 'Jogadores'),
        t('Who is in the crowd. These are assumptions: replace them with what your analytics say.', 'Quem está na multidão. São suposições: troque pelo que as suas métricas dizem.'),
        PLAYER_FIELDS, players, 1, LIMITS.players, t('Add type', 'Adicionar tipo'), () => ({ ...players.at(-1)!, name: `${t('Type', 'Tipo')} ${players.length + 1}` })),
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
          el('thead', {}, el('tr', {}, ...fields.map(({ label }) => el('th', { scope: 'col' }, t(...label))), el('td', {}))),
          el('tbody', {}, ...rows.map((row, index) =>
            el('tr', {},
              ...fields.map((field) => el('td', {}, this.input(economy, field, row, `${t(...field.label)}, ${String(row.name)}`))),
              el('td', {}, el('button', {
                type: 'button', class: 'quiet', 'aria-label': `${t('Remove', 'Remover')} ${String(row.name)}`, disabled: rows.length <= min,
                click: () => changeRows(() => rows.splice(index, 1)),
              }, t('Remove', 'Remover'))),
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
    const field = (label: [string, string], row: Row, options: Omit<Field, 'label'>) =>
      el('label', { class: 'rule' }, el('span', {}, t(...label)), this.input(economy, { label, ...options }, row, t(...label)));
    return el('section', {},
      el('h2', {}, t('Rules', 'Regras')),
      el('div', { class: 'rules' },
        field(['Economy', 'Economia'], general, { key: 'name', kind: 'text' }),
        field(['Currency', 'Moeda'], general, { key: 'currency', kind: 'text' }),
        field(['Starting place', 'Lugar inicial'], general, { key: 'start', kind: 'text' }),
        field(['Starting income per second', 'Renda inicial por segundo'], general, { key: 'income', min: 0.001, max: MAX }),
        field(['Offline income', 'Renda offline'], offline, { key: 'efficiency', kind: 'percent' }),
        field(['Offline hours that count', 'Horas offline que contam'], offline, { key: 'maxHours', min: 0, max: 720 }),
        field(['Days to simulate', 'Dias para simular'], general, { key: 'days', min: 1, max: LIMITS.days }),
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
      if (field.kind === 'percent') return `${local(String(Number((Number(value) * 100).toFixed(1))))}%`;
      // Never shows a rounded number, because leaving the field would save it.
      return parseNumber(shortNumber(Number(value))) === value ? shortNumber(Number(value)) : local(String(value));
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
