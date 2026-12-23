import { count } from './format.js';
import { t } from './language.js';
import { center, edge, type Layout } from './layout.js';
import { PLAYING, QUIT_OTHER, QUIT_WAITING, type Outcomes } from './engine/simulate.js';

/** Each dot stands for this many players. */
export const PER_DOT = 5;

const SKY = 256;
const GROUND = 34;
const UNDERGROUND = 160;
const HEIGHT = SKY + GROUND + UNDERGROUND;
/** Room for the number on top of each pile. */
const LABEL = 26;
const FOLLOW_SPEED = 9;

const COLORS = {
  sky: '#ffd23f', ground: '#ffffff', underground: '#1b2140',
  ink: '#1b2140', waiting: '#f4614a', other: '#7c88b0', onDark: '#ffffff',
};

/**
 * The crowd: above the ground, those still in the game, piled up in the place
 * they are at. Below it, those who quit there.
 */
export class Crowd {
  private context: CanvasRenderingContext2D;
  private outcomes: Outcomes | null = null;
  private layout: Layout | null = null;
  private names: string[] = [];
  private wall: number | null = null;
  /** Dots that ever get to each place, in order of arrival. */
  private arrivals: Uint16Array[] = [];
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private targetX = new Float32Array(0);
  private targetY = new Float32Array(0);
  private status = new Uint8Array(0);
  private pitch = 5;
  private playing: number[] = [];
  private quit: number[] = [];
  private frame = 0;
  private last = 0;
  private still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d')!;
  }

  resize(layout: Layout): void {
    this.layout = layout;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(layout.width * ratio);
    this.canvas.height = HEIGHT * ratio;
    this.canvas.style.width = `${layout.width}px`;
    this.canvas.style.height = `${HEIGHT}px`;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  show(outcomes: Outcomes, names: string[], wall: number | null, time: number): void {
    const dots = Math.floor(outcomes.players / PER_DOT);
    this.outcomes = outcomes;
    this.names = names;
    this.wall = wall;
    this.arrivals = names.map((_, place) => {
      const when = (dot: number) => outcomes.reachedAt[dot * PER_DOT * outcomes.places + place]!;
      const there = Array.from({ length: dots }, (_, dot) => dot).filter((dot) => when(dot) !== Infinity);
      return Uint16Array.from(there.sort((a, b) => when(a) - when(b)));
    });
    const isNew = this.x.length !== dots;
    if (isNew) {
      this.x = new Float32Array(dots);
      this.y = new Float32Array(dots);
      this.targetX = new Float32Array(dots);
      this.targetY = new Float32Array(dots);
      this.status = new Uint8Array(dots);
    }
    this.pitch = this.choosePitch(dots);
    this.moveTo(time);
    if (isNew) this.jump();
  }

  /** Puts everyone where they were at this instant, in seconds since joining. */
  moveTo(time: number): void {
    const { outcomes, layout } = this;
    if (!outcomes || !layout) return;
    const { places, reachedAt, endedAt, ending } = outcomes;
    const isAt = (player: number, place: number) =>
      reachedAt[player * places + place]! <= time &&
      (place === places - 1 || reachedAt[player * places + place + 1]! > time);
    const statusOf = (player: number) => {
      const how = ending[player]!;
      return (how === QUIT_WAITING || how === QUIT_OTHER) && endedAt[player]! <= time ? how : PLAYING;
    };

    const perRow = this.perRow();
    for (let place = 0; place < places; place++) {
      const here = Array.from(this.arrivals[place]!).filter((dot) => isAt(dot * PER_DOT, place));
      const start = center(layout, place) - ((perRow - 1) * this.pitch) / 2;
      let slot = 0;
      const stack = (status: number, y: number, direction: number) => {
        for (const dot of here) {
          if (statusOf(dot * PER_DOT) !== status) continue;
          this.status[dot] = status;
          this.targetX[dot] = start + (slot % perRow) * this.pitch;
          this.targetY[dot] = y + direction * (Math.floor(slot / perRow) + 0.5) * this.pitch;
          slot++;
        }
      };
      stack(PLAYING, SKY - 2, -1);
      slot = 0;
      stack(QUIT_WAITING, SKY + GROUND + 3, 1);
      stack(QUIT_OTHER, SKY + GROUND + 3, 1);
    }

    this.playing = new Array<number>(places).fill(0);
    this.quit = new Array<number>(places).fill(0);
    for (let player = 0; player < outcomes.players; player++) {
      let place = 0;
      while (place < places - 1 && reachedAt[player * places + place + 1]! <= time) place++;
      const status = statusOf(player);
      if (status === PLAYING) this.playing[place]!++;
      else if (status === QUIT_WAITING) this.quit[place]!++;
    }
    if (this.still.matches) this.jump();
    if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.animate);
    }
  }

  private perRow = () => Math.max(1, Math.floor((this.layout!.column * 0.88) / this.pitch));

  /** The largest dots that still fit: everyone starts in the first place, and nobody leaves the drawing. */
  private choosePitch(dots: number): number {
    const { outcomes } = this;
    const quit = this.names.map(() => 0);
    for (let dot = 0; dot < dots; dot++) {
      const player = dot * PER_DOT;
      if (outcomes!.ending[player] !== QUIT_WAITING && outcomes!.ending[player] !== QUIT_OTHER) continue;
      const row = player * outcomes!.places;
      let place = 0;
      while (place < this.names.length - 1 && outcomes!.reachedAt[row + place + 1] !== Infinity) place++;
      quit[place]!++;
    }
    const mostQuit = Math.max(...quit);
    for (let pitch = 8; pitch > 1.5; pitch -= 0.25) {
      this.pitch = pitch;
      const perRow = this.perRow();
      const fits = (amount: number, room: number) => Math.ceil(amount / perRow) * pitch <= room;
      if (fits(dots, SKY - LABEL - 12) && fits(mostQuit, UNDERGROUND - LABEL - 8)) return pitch;
    }
    return 1.5;
  }

  private jump(): void {
    this.x.set(this.targetX);
    this.y.set(this.targetY);
  }

  private animate = (now: number): void => {
    const follow = 1 - Math.exp((-Math.min(now - this.last, 50) / 1000) * FOLLOW_SPEED);
    this.last = now;
    let moving = false;
    for (let dot = 0; dot < this.x.length; dot++) {
      const dx = this.targetX[dot]! - this.x[dot]!;
      const dy = this.targetY[dot]! - this.y[dot]!;
      if (Math.abs(dx) + Math.abs(dy) < 0.3) {
        this.x[dot] = this.targetX[dot]!;
        this.y[dot] = this.targetY[dot]!;
      } else {
        this.x[dot]! += dx * follow;
        this.y[dot]! += dy * follow;
        moving = true;
      }
    }
    this.draw();
    this.frame = moving ? requestAnimationFrame(this.animate) : 0;
  };

  private draw(): void {
    const { context: c, layout } = this;
    if (!layout) return;
    c.fillStyle = COLORS.sky;
    c.fillRect(0, 0, layout.width, SKY);
    c.fillStyle = COLORS.underground;
    c.fillRect(0, SKY + GROUND, layout.width, UNDERGROUND);
    c.fillStyle = COLORS.ground;
    c.fillRect(0, SKY, layout.width, GROUND);

    if (this.wall !== null) {
      c.fillStyle = COLORS.ink;
      c.fillRect(edge(layout, this.wall + 1) - 3, 16, 6, SKY - 16);
    }

    for (const [status, color] of [[PLAYING, COLORS.ink], [QUIT_OTHER, COLORS.other], [QUIT_WAITING, COLORS.waiting]] as const) {
      c.fillStyle = color;
      c.beginPath();
      const radius = this.pitch * 0.41;
      for (let dot = 0; dot < this.x.length; dot++) {
        if (this.status[dot] !== status) continue;
        c.moveTo(this.x[dot]! + radius, this.y[dot]!);
        c.arc(this.x[dot]!, this.y[dot]!, radius, 0, Math.PI * 2);
      }
      c.fill();
    }

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const perRow = this.perRow();
    const rows = (amount: number) => Math.ceil(amount / PER_DOT / perRow) * this.pitch;
    this.names.forEach((name, place) => {
      const x = center(layout, place);
      c.font = "600 14px 'Gabarito Variable', sans-serif";
      c.fillStyle = COLORS.ink;
      c.fillText(name, x, SKY + GROUND / 2 + 1, layout.column - 10);
      c.font = "600 15px 'Gabarito Variable', sans-serif";
      if (this.playing[place]) c.fillText(count(this.playing[place]!), x, SKY - rows(this.playing[place]!) - 16);
    });
    c.fillStyle = COLORS.onDark;
    c.font = "600 14px 'Gabarito Variable', sans-serif";
    this.names.forEach((_, place) => {
      if (!this.quit[place]) return;
      const bottom = this.bottomOf(place);
      const label = `${count(this.quit[place]!)} ${t('quit waiting', 'desistiram')}`;
      const fits = c.measureText(label).width < layout.column - 6;
      c.fillText(fits ? label : count(this.quit[place]!), center(layout, place), bottom + 14);
    });
  }

  private bottomOf(place: number): number {
    const layout = this.layout!;
    let bottom = SKY + GROUND;
    for (const dot of this.arrivals[place]!) {
      if (this.status[dot] === PLAYING) continue;
      if (Math.abs(this.targetX[dot]! - center(layout, place)) > layout.column / 2) continue;
      bottom = Math.max(bottom, this.targetY[dot]! + this.pitch / 2);
    }
    return bottom;
  }
}
