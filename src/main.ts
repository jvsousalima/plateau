import '@fontsource-variable/gabarito';
import './style.css';
import { analyze, type Report } from './engine/analyze.js';
import { parseEconomy, type Economy } from './engine/economy.js';
import { toLuau } from './engine/luau.js';
import type { Outcomes } from './engine/simulate.js';
import { Bands } from './bands.js';
import { Crowd } from './crowd.js';
import { byId, el } from './dom.js';
import { Editor } from './editor.js';
import { EXAMPLES } from './examples.js';
import { count, duration, percent } from './format.js';
import { edge, layoutFor, type Layout } from './layout.js';
import { fromHash, toHash } from './link.js';
import { Pool } from './pool.js';

const PLAY_SECONDS = 13;
/** Most of the action is in the first hours, so the timeline gives them more room. */
const TIME_CURVE = 3;
const TIME_MARKS: [number, string][] = [
  [3600, '1 hour'], [6 * 3600, '6 hours'], [86400, '1 day'], [3 * 86400, '3 days'],
  [7 * 86400, '1 week'], [14 * 86400, '2 weeks'], [30 * 86400, '1 month'], [60 * 86400, '2 months'],
];

let economy: Economy = structuredClone(EXAMPLES[0]!);
/** What "back to the original" returns to, and what changes are compared with. */
let original: Economy = structuredClone(economy);
let originalReport: Report | null = null;
let report: Report | null = null;
let outcomes: Outcomes | null = null;
let layout: Layout;
let moment = 1;
let playing = false;
let playedOnce = false;
/** After loading an economy, small screens start on the wall instead of on the first place. */
let findWall = false;

const board = byId('board');
const time = byId<HTMLInputElement>('time');
const play = byId<HTMLButtonElement>('play');
const notice = byId('notice');
const crowd = new Crowd(byId<HTMLCanvasElement>('crowd'));
const bands = new Bands(document.querySelector<SVGSVGElement>('#bands')!, byId('tooltip'), () => {
  editor.refresh();
  changed(false);
});
const editor = new Editor(byId('editor'), () => changed(false));
const pool = new Pool(showResult, () => say('The simulation stopped. Reload the page to try again.'));

const seconds = () => economy.days * 86400 * moment ** TIME_CURVE;
const names = (source: Economy) => [source.start, ...source.stages.map((stage) => stage.name)];
const isEdited = () => JSON.stringify(economy) !== JSON.stringify(original);

function say(message: string): void {
  notice.textContent = message;
}

/** Replaces the whole economy: another example, a link, or a file. */
function load(next: Economy): void {
  economy = structuredClone(next);
  original = structuredClone(next);
  originalReport = null;
  findWall = true;
  changed(true);
}

function changed(redrawTables: boolean): void {
  say('');
  if (redrawTables) editor.render(economy);
  pool.run(economy);
}

function showResult(simulated: Economy, result: Outcomes): void {
  outcomes = result;
  report = analyze(simulated, result);
  if (!originalReport && JSON.stringify(simulated) === JSON.stringify(original)) originalReport = report;
  render(simulated);
  if (findWall) {
    findWall = false;
    board.scrollLeft = report.wall === null ? 0 : edge(layout, report.wall + 1) - board.clientWidth * 0.6;
  }
  if (!playedOnce) {
    playedOnce = true;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) startPlaying();
  }
}

function render(simulated: Economy = economy): void {
  if (!report || !outcomes) return;
  const { paddingLeft, paddingRight } = getComputedStyle(board);
  layout = layoutFor(board.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight), outcomes.places);
  crowd.resize(layout);
  crowd.show(outcomes, names(simulated), report.wall, seconds());
  // During a drag the screen may already be one price ahead of the result.
  if (economy.stages.length === simulated.stages.length) bands.update(economy, original, report, layout);
  renderVerdict(simulated, report);
  renderTable(report);
  renderTime();
  document.querySelectorAll<HTMLButtonElement>('#examples button').forEach((button, index) => {
    button.setAttribute('aria-pressed', String(EXAMPLES[index]!.name === economy.name));
  });
}

function renderVerdict(simulated: Economy, { wall, places, finished, quitWaiting, quitOther, players }: Report): void {
  const last = places.at(-1)!.name;
  const done = percent(finished / players);
  if (wall === null) {
    byId('verdict').textContent = `No wall: ${done} of players make it to ${last}.`;
    const worst = places.slice(0, -1).reduce((a, b) => (b.quitRate > a.quitRate ? b : a));
    const onTheWay = players - finished - quitWaiting - quitOther;
    byId('detail').textContent =
      `The hardest place is ${worst.name}, where ${percent(worst.quitRate)} quit waiting.` +
      (onTheWay ? ` After ${simulated.days} days, ${percent(onTheWay / players)} are still on their way.` : '');
  } else {
    const place = places[wall]!;
    byId('verdict').textContent =
      `${percent(place.quitRate)} of the players who reach ${place.name} quit waiting for ${places[wall + 1]!.name}.`;
    byId('detail').textContent =
      `That is ${count(place.quitWaiting)} of ${count(players)} simulated players, the biggest loss in this economy. Only ${done} make it to ${last}.`;
  }

  const edited = isEdited();
  const walls = places.some((place, index) => index < places.length - 1 && place.quitRate >= 0.1);
  byId('smooth').hidden = !walls;
  byId('reset').hidden = !edited;
  const before = originalReport ? originalReport.finished / originalReport.players : null;
  byId('compare').textContent =
    edited && before !== null ? `It was ${percent(before)} before your changes.` : '';
  byId('hint').textContent =
    'Drag a price up or down to see the crowd react.' +
    (bands.showsOriginal ? ' The dashed line shows the original prices.' : '');
}

function renderTable({ places }: Report): void {
  byId('numbers').replaceChildren(
    ...places.map((place, index) => {
      const last = index === places.length - 1;
      const cells = [
        count(place.arrived),
        last ? '' : `${count(place.quitWaiting)} (${percent(place.quitRate)})`,
        last ? '' : count(place.quitOther),
        last || !place.wait ? '' : duration(place.wait[1]),
        place.played === null ? '' : index ? duration(place.played) : '0',
      ];
      return el('tr', {}, el('th', { scope: 'row' }, place.name), ...cells.map((cell) => el('td', {}, cell)));
    }),
  );
}

function renderTime(): void {
  time.value = String(moment);
  const now = seconds();
  const label = now < 86400 ? duration(now) : `Day ${Math.min(economy.days, Math.floor(now / 86400) + 1)}`;
  byId('clock').textContent = label;
  time.setAttribute('aria-valuetext', label);
  play.textContent = playing ? 'Pause' : 'Play';
  byId('marks').replaceChildren(
    ...TIME_MARKS.filter(([at]) => at <= economy.days * 86400).map(([at, text]) => {
      const share = (at / (economy.days * 86400)) ** (1 / TIME_CURVE);
      return el('span', { style: `--at: ${share}` }, text);
    }),
  );
}

function startPlaying(): void {
  if (moment >= 1) moment = 0;
  playing = true;
  let last = performance.now();
  const step = (now: number) => {
    if (!playing) return;
    moment = Math.min(1, moment + (now - last) / 1000 / PLAY_SECONDS);
    last = now;
    if (moment >= 1) playing = false;
    crowd.moveTo(seconds());
    renderTime();
    if (playing) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

play.addEventListener('click', () => {
  if (playing) playing = false;
  else startPlaying();
  renderTime();
});

time.addEventListener('input', () => {
  playing = false;
  moment = Number(time.value);
  crowd.moveTo(seconds());
  renderTime();
});

byId('crowd').addEventListener('pointermove', (event) => {
  const x = event.clientX - byId('crowd').getBoundingClientRect().left;
  const place = Math.floor((x - edge(layout, 0)) / layout.column);
  if (place >= 0 && place < layout.places) bands.showTooltip(event, place);
  else bands.hideTooltip();
});
byId('crowd').addEventListener('pointerleave', () => bands.hideTooltip());

byId<HTMLButtonElement>('smooth').addEventListener('click', async (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  const asked = JSON.stringify(economy);
  button.disabled = true;
  button.textContent = 'Trying prices';
  try {
    const { stages } = await pool.smooth(economy);
    // If something changed meanwhile, the answer is about another economy.
    if (JSON.stringify(economy) !== asked) return;
    const cut = stages.some((stage, i) => stage.price !== economy.stages[i]!.price);
    economy.stages = stages;
    changed(true);
    if (!cut) say('Stage prices alone do not fix this. Try stronger or cheaper upgrades.');
  } catch {
    say('Could not find new prices. Reload the page to try again.');
  } finally {
    button.disabled = false;
    button.textContent = 'Smooth the walls';
  }
});

byId('reset').addEventListener('click', () => load(original));

EXAMPLES.forEach((example) =>
  byId('examples').append(
    el('button', {
      type: 'button',
      click: () => {
        history.replaceState(null, '', location.pathname);
        load(example);
      },
    }, example.name),
  ),
);

async function copy(text: string, button: HTMLButtonElement): Promise<void> {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy blocked';
  }
  setTimeout(() => (button.textContent = label), 1600);
}

byId<HTMLButtonElement>('share').addEventListener('click', async (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  history.replaceState(null, '', location.pathname + (await toHash(economy)));
  await copy(location.href, button);
});

const files = byId<HTMLDialogElement>('files');
const json = byId<HTMLTextAreaElement>('json');
byId('open-files').addEventListener('click', () => {
  json.value = JSON.stringify(economy, null, 2);
  byId('json-error').textContent = '';
  files.showModal();
});
byId('close-files').addEventListener('click', () => files.close());
byId<HTMLButtonElement>('copy-luau').addEventListener('click', (event) => copy(toLuau(economy), event.currentTarget as HTMLButtonElement));
byId<HTMLButtonElement>('copy-json').addEventListener('click', (event) => copy(JSON.stringify(economy, null, 2), event.currentTarget as HTMLButtonElement));
byId('load-json').addEventListener('click', () => {
  try {
    load(parseEconomy(JSON.parse(json.value)));
    files.close();
  } catch (error) {
    byId('json-error').textContent =
      error instanceof SyntaxError ? 'This is not valid JSON.' : (error as Error).message;
  }
});

new ResizeObserver(() => render()).observe(board);
void document.fonts.load("600 14px 'Gabarito Variable'").then(() => render());

async function start(): Promise<void> {
  try {
    load((await fromHash(location.hash)) ?? EXAMPLES[0]!);
  } catch {
    load(EXAMPLES[0]!);
    say('This link is damaged, so here is an example instead.');
  }
}
addEventListener('hashchange', () => void start());
void start();
