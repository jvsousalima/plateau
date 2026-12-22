import type { Economy } from './economy.js';
import { FINISHED, QUIT_OTHER, QUIT_WAITING, type Outcomes } from './simulate.js';

export interface PlaceReport {
  name: string;
  arrived: number;
  quitWaiting: number;
  quitOther: number;
  /** Share of those who arrived and quit because of the wait. */
  quitRate: number;
  /** Longest wait between purchases, in seconds: 10th, 50th and 90th percentiles. */
  wait: [number, number, number] | null;
  /** Median play time to get here, in seconds, among those who did. */
  played: number | null;
}

export interface Report {
  players: number;
  places: PlaceReport[];
  finished: number;
  quitWaiting: number;
  quitOther: number;
  /** Index of the place that costs the most players, or null if none stands out. */
  wall: number | null;
}

/** Below this share, people quitting in a place is noise rather than a wall. */
export const WALL_RATE = 0.1;
/** Fewer players than this say little about a place. */
const MIN_SAMPLE = 20;

function percentiles(values: number[]): [number, number, number] | null {
  if (values.length === 0) return null;
  values.sort((a, b) => a - b);
  const at = (share: number) => values[Math.round((values.length - 1) * share)]!;
  return [at(0.1), at(0.5), at(0.9)];
}

export function analyze(economy: Economy, outcomes: Outcomes): Report {
  const { players, places: width } = outcomes;
  const places = [economy.start, ...economy.stages.map((stage) => stage.name)].map(
    (name, place): PlaceReport => {
      const waits: number[] = [];
      const played: number[] = [];
      let quitWaiting = 0;
      let quitOther = 0;
      for (let player = 0; player < players; player++) {
        const cell = player * width + place;
        if (outcomes.reachedAt[cell] === Infinity) continue;
        played.push(outcomes.playedAt[cell]!);
        if (!Number.isNaN(outcomes.longestWait[cell]!)) waits.push(outcomes.longestWait[cell]!);
        const isLast = place === width - 1 || outcomes.reachedAt[cell + 1] === Infinity;
        if (isLast && outcomes.ending[player] === QUIT_WAITING) quitWaiting++;
        if (isLast && outcomes.ending[player] === QUIT_OTHER) quitOther++;
      }
      return {
        name,
        arrived: played.length,
        quitWaiting,
        quitOther,
        quitRate: played.length ? quitWaiting / played.length : 0,
        wait: percentiles(waits),
        played: percentiles(played)?.[1] ?? null,
      };
    },
  );

  let wall: number | null = null;
  places.forEach((place, index) => {
    if (place.quitRate < WALL_RATE || place.arrived < MIN_SAMPLE) return;
    if (wall === null || place.quitWaiting > places[wall]!.quitWaiting) wall = index;
  });

  const count = (ending: number) => outcomes.ending.reduce((sum, value) => sum + (value === ending ? 1 : 0), 0);
  return {
    players,
    places,
    finished: count(FINISHED),
    quitWaiting: count(QUIT_WAITING),
    quitOther: count(QUIT_OTHER),
    wall,
  };
}
