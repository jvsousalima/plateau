import { local, t } from './language.js';

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc'];

/** 1234567 -> "1.23M", or "1,23M" in Portuguese. Rounds before choosing the suffix, so 999,999 is 1M and not 1000K. */
export function shortNumber(value: number): string {
  if (value < 1000) return local(String(Number(value.toFixed(2))));
  const rounded = Number(value.toPrecision(3));
  const group = Math.floor(Math.log10(rounded) / 3);
  if (group >= SUFFIXES.length) return local(rounded.toExponential().replace('+', ''));
  return `${local(String(Number((rounded / 1000 ** group).toPrecision(3))))}${SUFFIXES[group]}`;
}

/** In Portuguese the comma is the decimal mark, and a point is one too unless it separates thousands: 1.5M, 2.000. */
const inEnglish = (text: string): string =>
  t(
    text.replaceAll(',', ''),
    text.includes(',') || /^[1-9]\d{0,2}(\.\d{3})+(?!\d)/.test(text) ? text.replaceAll('.', '').replace(',', '.') : text,
  );

/** Reads "1.5M", "2,000" or "3e7"; NaN when it is none of those. */
export function parseNumber(text: string): number {
  const match = /^([\d.]+(?:e\d+)?)([a-z]*)$/i.exec(inEnglish(text.trim()));
  if (!match) return NaN;
  const group = SUFFIXES.findIndex((suffix) => suffix.toLowerCase() === match[2]!.toLowerCase());
  return group === -1 ? NaN : Number(match[1]) * 1000 ** group;
}

export const percent = (share: number): string => {
  const value = share * 100;
  return `${value > 0 && value < 1 ? '<1' : Math.round(value)}%`;
};

export const count = (value: number): string => value.toLocaleString(t('en', 'pt-BR'));

export function duration(seconds: number): string {
  if (seconds < 1) return t('none', 'nenhuma');
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${local(String(seconds < 600 ? Number((seconds / 60).toFixed(1)) : minutes))} min`;
  const hours = seconds / 3600;
  return hours < 48 ? `${local(String(Number(hours.toFixed(1))))} h` : `${local(String(Number((hours / 24).toFixed(1))))} ${t('days', 'dias')}`;
}
