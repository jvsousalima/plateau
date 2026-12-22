const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc'];

/** 1234567 -> "1.23M". Rounds before choosing the suffix, so 999,999 is 1M and not 1000K. */
export function shortNumber(value: number): string {
  if (value < 1000) return String(Number(value.toFixed(2)));
  const rounded = Number(value.toPrecision(3));
  const group = Math.floor(Math.log10(rounded) / 3);
  if (group >= SUFFIXES.length) return rounded.toExponential().replace('+', '');
  return `${Number((rounded / 1000 ** group).toPrecision(3))}${SUFFIXES[group]}`;
}

/** Reads "1.5M", "2,000" or "3e7"; NaN when it is none of those. */
export function parseNumber(text: string): number {
  const match = /^([\d.]+(?:e\d+)?)([a-z]*)$/i.exec(text.trim().replaceAll(',', ''));
  if (!match) return NaN;
  const group = SUFFIXES.findIndex((suffix) => suffix.toLowerCase() === match[2]!.toLowerCase());
  return group === -1 ? NaN : Number(match[1]) * 1000 ** group;
}

export const percent = (share: number): string => {
  const value = share * 100;
  return `${value > 0 && value < 1 ? '<1' : Math.round(value)}%`;
};

export const count = (value: number): string => value.toLocaleString('en');

export function duration(seconds: number): string {
  if (seconds < 1) return 'none';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${seconds < 600 ? Number((seconds / 60).toFixed(1)) : minutes} min`;
  const hours = seconds / 3600;
  return hours < 48 ? `${Number(hours.toFixed(1))} h` : `${Number((hours / 24).toFixed(1))} days`;
}
