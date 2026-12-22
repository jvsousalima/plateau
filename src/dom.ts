type Props = Record<string, string | number | boolean | ((event: any) => void) | undefined>;

function fill<T extends Element>(node: T, props: Props, children: (Node | string)[]): T {
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === 'function') node.addEventListener(key, value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children);
  return node;
}

/** Text always goes in as text: names may come from a link made by someone else. */
export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Props = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => fill(document.createElement(tag), props, children);

export const svg = <K extends keyof SVGElementTagNameMap>(
  tag: K, props: Props = {}, ...children: (Node | string)[]
): SVGElementTagNameMap[K] => fill(document.createElementNS('http://www.w3.org/2000/svg', tag), props, children);

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} is missing`);
  return node as T;
}
