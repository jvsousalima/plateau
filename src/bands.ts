import type { Report } from './engine/analyze.js';
import type { Economy } from './engine/economy.js';
import { roundPrice } from './engine/smooth.js';
import { el, svg } from './dom.js';
import { count, duration, percent, shortNumber } from './format.js';
import { t } from './language.js';
import { center, edge, type Layout } from './layout.js';

const WAIT = { top: 34, height: 128 };
const PRICE = { top: 222, height: 170 };
const HEIGHT = PRICE.top + PRICE.height + 22;
/** Waits shorter than this feel the same. */
const SHORTEST = 10;
const WAIT_TICKS = [10, 60, 600, 3600, 36000, 360000];
const KEY_STEP = 1.1;

/** The two charts under the crowd: how long people wait, and the prices that make them wait. */
export class Bands {
  private economy!: Economy;
  private original!: Economy;
  private report!: Report;
  private layout!: Layout;
  private range: [number, number] = [0, 1];
  private dragging: number | null = null;
  private focused: number | null = null;
  /** Whether the original prices are on the chart, because some of them changed. */
  showsOriginal = false;

  constructor(
    private host: SVGSVGElement,
    private tooltip: HTMLElement,
    private onPrice: (stage: number, price: number) => void,
  ) {
    host.addEventListener('pointermove', (event) => this.drag(event));
    for (const name of ['pointerup', 'pointercancel']) host.addEventListener(name, () => this.drop());
  }

  update(economy: Economy, original: Economy, report: Report, layout: Layout): void {
    Object.assign(this, { economy, original, report, layout });
    if (this.dragging === null) this.range = this.priceRange();
    this.draw();
  }

  private priceRange(): [number, number] {
    const prices = [...this.economy.stages, ...this.original.stages].map((stage) => Math.log10(stage.price));
    return [Math.min(...prices) - 0.5, Math.max(...prices) + 0.5];
  }

  private priceY(price: number): number {
    const [low, high] = this.range;
    const share = (Math.log10(price) - low) / (high - low);
    return PRICE.top + PRICE.height * (1 - Math.max(0, Math.min(1, share)));
  }

  private drag(event: PointerEvent): void {
    if (this.dragging === null) return;
    const y = event.clientY - this.host.getBoundingClientRect().top;
    const [low, high] = this.range;
    const share = Math.max(0, Math.min(1, 1 - (y - PRICE.top) / PRICE.height));
    this.set(this.dragging, 10 ** (low + share * (high - low)));
  }

  private drop(): void {
    if (this.dragging === null) return;
    this.dragging = null;
    this.range = this.priceRange();
    this.draw();
  }

  private set(stage: number, price: number): void {
    const rounded = Math.min(1e30, roundPrice(price));
    if (rounded === this.economy.stages[stage]!.price) return;
    this.economy.stages[stage]!.price = rounded;
    this.draw();
    this.onPrice(stage, rounded);
  }

  private draw(): void {
    const { layout, report, economy } = this;
    this.host.setAttribute('width', String(layout.width));
    this.host.setAttribute('height', String(HEIGHT));
    const parts: SVGElement[] = [];
    const right = edge(layout, layout.places);

    const slowest = Math.max(600, ...report.places.map((place) => place.wait?.[2] ?? 0));
    const top = Math.log(slowest * 1.3);
    const waitY = (seconds: number) =>
      WAIT.top + WAIT.height *
        (1 - (Math.log(Math.max(SHORTEST, seconds)) - Math.log(SHORTEST)) / (top - Math.log(SHORTEST)));

    parts.push(svg('text', { x: 0, y: 14, class: 'band-title' }, t('Longest wait between purchases', 'Maior espera entre compras')));
    for (const tick of WAIT_TICKS.filter((value) => value <= slowest * 1.3)) {
      const y = waitY(tick);
      parts.push(
        svg('line', { x1: layout.left, x2: right, y1: y, y2: y, class: 'grid' }),
        svg('text', { x: layout.left - 10, y: y + 4, class: 'tick' }, duration(tick)),
      );
    }
    report.places.forEach((place, index) => {
      if (!place.wait || index === layout.places - 1) return;
      const x = center(layout, index);
      const [low, middle, high] = place.wait.map(waitY) as [number, number, number];
      parts.push(
        svg('line', { x1: x, x2: x, y1: low, y2: high, class: 'wait-range' }),
        svg('circle', { cx: x, cy: middle, r: 6, class: 'wait-median' }),
        svg('text', { x: x + 14, y: middle + 4, class: 'value' }, duration(place.wait[1])),
      );
    });

    parts.push(svg('text', { x: 0, y: PRICE.top - 22, class: 'band-title' }, `${t('Price to unlock, in', 'Preço para desbloquear, em')} ${economy.currency}`));
    const [low, high] = this.range;
    const step = Math.max(1, Math.ceil((high - low) / 4));
    for (let power = Math.ceil(low); power <= high; power += step) {
      const y = this.priceY(10 ** power);
      parts.push(
        svg('line', { x1: layout.left, x2: right, y1: y, y2: y, class: 'grid' }),
        svg('text', { x: layout.left - 10, y: y + 4, class: 'tick' }, shortNumber(10 ** power)),
      );
    }
    const path = (source: Economy) =>
      source.stages.map((stage, i) => `${i ? 'L' : 'M'}${edge(layout, i + 1)} ${this.priceY(stage.price)}`).join('');
    const comparable = this.original.stages.length === economy.stages.length;
    this.showsOriginal = comparable && economy.stages.some((stage, i) => stage.price !== this.original.stages[i]!.price);
    if (this.showsOriginal) parts.push(svg('path', { d: path(this.original), class: 'price-before' }));
    parts.push(svg('path', { d: path(economy), class: 'price-line' }));

    if (report.wall !== null) {
      const x = edge(layout, report.wall + 1);
      parts.push(svg('line', { x1: x, x2: x, y1: 0, y2: HEIGHT, class: 'wall-line' }));
    }

    report.places.forEach((place, index) => {
      parts.push(
        svg('rect', {
          x: edge(layout, index), y: 0, width: layout.column, height: PRICE.top - 40, class: 'hit',
          pointerenter: (event: PointerEvent) => this.showTooltip(event, index),
          pointermove: (event: PointerEvent) => this.showTooltip(event, index),
          pointerleave: () => this.hideTooltip(),
        }, svg('title', {}, place.name)),
      );
    });

    let handleToFocus: SVGElement | null = null;
    economy.stages.forEach((stage, index) => {
      const x = edge(layout, index + 1);
      const y = this.priceY(stage.price);
      const last = index === economy.stages.length - 1;
      const handle = svg(
        'g',
        {
          class: `handle${this.dragging === index ? ' dragging' : ''}`, tabindex: 0, role: 'slider',
          'aria-orientation': 'vertical', 'aria-label': `${t('Price of', 'Preço de')} ${stage.name}`,
          'aria-valuenow': stage.price, 'aria-valuemin': 1, 'aria-valuemax': 1e30,
          'aria-valuetext': `${shortNumber(stage.price)} ${economy.currency}`,
          pointerdown: (event: PointerEvent) => {
            event.preventDefault();
            this.dragging = this.focused = index;
            this.host.setPointerCapture(event.pointerId);
            this.draw();
          },
          focus: () => (this.focused = index),
          blur: () => { if (this.dragging === null) this.focused = null; },
          keydown: (event: KeyboardEvent) => {
            const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
            if (!direction) return;
            event.preventDefault();
            const step = Math.max(1, stage.price * (KEY_STEP - 1));
            this.set(index, Math.max(1, stage.price + direction * step));
          },
        },
        svg('circle', { cx: x, cy: y, r: 22, class: 'grab' }),
        svg('circle', { cx: x, cy: y, r: 9, class: 'knob' }),
        svg('text', { x: last ? x + 8 : x, y: y - 17, class: `value ${last ? 'end' : 'middle'}` }, shortNumber(stage.price)),
      );
      if (this.focused === index) handleToFocus = handle;
      parts.push(handle);
    });
    this.host.replaceChildren(...parts);
    // Redrawing replaces the handle, and the keyboard must not lose its place.
    (handleToFocus as SVGElement | null)?.focus({ preventScroll: true });
  }

  showTooltip(event: PointerEvent, index: number): void {
    const place = this.report?.places[index];
    if (!place) return;
    const isLast = index === this.report.places.length - 1;
    const line = (value: string, label: string) => el('div', {}, el('b', {}, value), ` ${label}`);
    this.tooltip.replaceChildren(
      el('strong', {}, place.name),
      line(count(place.arrived), t('got here', 'chegaram')),
      ...(isLast ? [] : [
        line(count(place.quitWaiting), `${t('quit waiting', 'desistiram de esperar')} (${percent(place.quitRate)})`),
        line(count(place.quitOther), t('left for other reasons', 'saíram por outros motivos')),
      ]),
      ...(place.wait && !isLast ? [
        line(duration(place.wait[1]), t('typical longest wait', 'de maior espera típica')),
        el('div', {}, t(`8 in 10 waited ${duration(place.wait[0])} to ${duration(place.wait[2])}`, `8 em cada 10 esperaram de ${duration(place.wait[0])} a ${duration(place.wait[2])}`)),
      ] : []),
      ...(place.played ? [line(duration(place.played), t('of play to get here', 'de jogo até aqui'))] : []),
    );
    this.tooltip.hidden = false;
    const { width, height } = this.tooltip.getBoundingClientRect();
    const x = event.clientX + 16 + width > innerWidth ? event.clientX - width - 16 : event.clientX + 16;
    const y = Math.min(event.clientY + 16, innerHeight - height - 8);
    this.tooltip.style.transform = `translate(${Math.max(8, x)}px, ${y}px)`;
  }

  hideTooltip(): void {
    this.tooltip.hidden = true;
  }
}
