import { parseEconomy, type Economy } from './engine/economy.js';
import { t } from './language.js';

const PREFIX = '#e=';
/** No real economy gets near this; a link that does is trying to fill up the memory. */
const MAX_BYTES = 200_000;

async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) throw new Error(t('This link is too large.', 'Este link é grande demais.'));
    chunks.push(value);
  }
  const whole = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    whole.set(chunk, at);
    at += chunk.length;
  }
  return whole;
}

/** The whole economy travels inside the link: nothing is stored on a server. */
export async function toHash(economy: Economy): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(economy)), new CompressionStream('deflate-raw'));
  const text = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  return PREFIX + text.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** null when the address carries no economy. */
export async function fromHash(hash: string): Promise<Economy | null> {
  if (!hash.startsWith(PREFIX)) return null;
  const text = atob(hash.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0));
  const json = new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw')));
  return parseEconomy(JSON.parse(json));
}
