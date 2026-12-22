import type { Economy } from './engine/economy.js';
import { emptyOutcomes, type Outcomes } from './engine/simulate.js';
import type { Job } from './engine/worker.js';

const PLAYERS = 5000;

/** Runs the crowd on several cores. While a price is dragged, only the latest version matters. */
export class Pool {
  private workers = Array.from(
    { length: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) },
    () => new Worker(new URL('./engine/worker.ts', import.meta.url), { type: 'module' }),
  );
  private busy = false;
  private next: Economy | null = null;

  constructor(
    private onResult: (economy: Economy, outcomes: Outcomes) => void,
    private onError: () => void,
  ) {}

  run(economy: Economy): void {
    this.next = structuredClone(economy);
    if (!this.busy) void this.work();
  }

  smooth(economy: Economy): Promise<Economy> {
    return this.ask<Economy>(this.workers[0]!, { kind: 'smooth', economy });
  }

  private async work(): Promise<void> {
    this.busy = true;
    try {
      while (this.next) {
        const economy = this.next;
        this.next = null;
        const outcomes = await this.simulate(economy);
        this.onResult(economy, outcomes);
      }
    } catch {
      this.onError();
    } finally {
      this.busy = false;
    }
  }

  private async simulate(economy: Economy): Promise<Outcomes> {
    const count = Math.ceil(PLAYERS / this.workers.length);
    const parts = await Promise.all(
      this.workers.map((worker, index) => {
        const first = index * count;
        return this.ask<Outcomes>(worker, {
          kind: 'simulate', economy, first, count: Math.min(count, PLAYERS - first),
        });
      }),
    );
    const whole = emptyOutcomes(economy, PLAYERS);
    let row = 0;
    for (const part of parts) {
      const cell = row * whole.places;
      whole.reachedAt.set(part.reachedAt, cell);
      whole.playedAt.set(part.playedAt, cell);
      whole.longestWait.set(part.longestWait, cell);
      whole.endedAt.set(part.endedAt, row);
      whole.ending.set(part.ending, row);
      whole.type.set(part.type, row);
      row += part.players;
    }
    return whole;
  }

  /** Each worker answers in the order it was asked. */
  private ask<T>(worker: Worker, job: Job): Promise<T> {
    return new Promise((resolve, reject) => {
      const stop = new AbortController();
      const { signal } = stop;
      worker.addEventListener('message', ({ data }) => (stop.abort(), resolve(data as T)), { signal });
      worker.addEventListener('error', () => (stop.abort(), reject(new Error('worker'))), { signal });
      worker.postMessage(job);
    });
  }
}
