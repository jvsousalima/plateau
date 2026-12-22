import type { Economy } from './economy.js';
import { simulate } from './simulate.js';
import { smooth } from './smooth.js';

export type Job =
  | { kind: 'simulate'; economy: Economy; first: number; count: number }
  | { kind: 'smooth'; economy: Economy };

self.onmessage = ({ data }: MessageEvent<Job>) => {
  if (data.kind === 'smooth') {
    self.postMessage(smooth(data.economy));
    return;
  }
  const outcomes = simulate(data.economy, data.first, data.count);
  const buffers = Object.values(outcomes).flatMap((value) => (ArrayBuffer.isView(value) ? [value.buffer] : []));
  self.postMessage(outcomes, { transfer: buffers });
};
