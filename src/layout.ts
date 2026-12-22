/** The crowd and the charts below it share the same columns: one per place. */
export interface Layout {
  width: number;
  left: number;
  column: number;
  places: number;
}

const LEFT = 58;
const RIGHT = 14;
const MIN_COLUMN = 74;

export function layoutFor(available: number, places: number): Layout {
  const column = Math.max(MIN_COLUMN, (available - LEFT - RIGHT) / places);
  return { width: Math.floor(LEFT + column * places + RIGHT), left: LEFT, column, places };
}

export const edge = (layout: Layout, place: number): number => layout.left + layout.column * place;
export const center = (layout: Layout, place: number): number => edge(layout, place + 0.5);
