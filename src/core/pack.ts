/** Places sections in columns so that a wide page has no holes. */

export interface PackItem {
  /** Natural height for each allowed column span. Height 0: hidden. */
  sizes: { span: number; height: number }[];
  /** May be made taller to end level with its neighbours. */
  grow: boolean;
}

export interface PackBox {
  col: number;
  span: number;
  y: number;
  /** Natural height. */
  height: number;
  /** Height to fill, `height` or more. */
  fill: number;
}

/** More placements than this are not tried; every section then goes under the shortest column. */
const MOST = 40_000;

/** Fills the space under a section, shared with the sections right above it in the same columns. */
function stretch(boxes: PackBox[], items: PackItem[], end: number, gap: number): number {
  let holes = 0;
  const below = (b: PackBox, c: number): number => {
    let y = end + gap;
    for (const o of boxes)
      if (o !== b && o.height && o.y > b.y && c >= o.col && c < o.col + o.span)
        y = Math.min(y, o.y);
    return y - gap;
  };
  boxes.forEach((b, i) => {
    if (!b.height) return;
    const floors = Array.from({ length: b.span }, (_, k) => below(b, b.col + k));
    const floor = Math.min(...floors);
    holes += floors.reduce((t, f) => t + f - floor, 0);
    const room = floor - b.y - b.height;
    if (room < 1) return;
    if (!items[i].grow) {
      holes += room * b.span;
      return;
    }
    // The column of same-width sections that ends here shares the room.
    const run = [b];
    for (let up: PackBox | undefined = b; up;) {
      const from: PackBox = up;
      up = boxes.find(
        (o, k) =>
          items[k].grow &&
          o.height > 0 &&
          o.col === from.col &&
          o.span === from.span &&
          Math.abs(o.y + o.height + gap - from.y) < 1,
      );
      if (up) run.unshift(up);
    }
    const total = run.reduce((t, o) => t + o.height, 0);
    let shift = 0;
    for (const o of run) {
      const more = (room * o.height) / total;
      o.y += shift;
      o.fill = o.height + more;
      shift += more;
    }
  });
  return holes;
}

/** Columns that stay empty from top to bottom. */
const unused = (boxes: PackBox[], columns: number): number =>
  Array.from({ length: columns }, (_, c) => c).filter(
    (c) => !boxes.some((b) => b.height && c >= b.col && c < b.col + b.span),
  ).length;

export function pack(
  items: PackItem[],
  columns: number,
  gap: number,
): { boxes: PackBox[]; height: number } {
  let tries = 1;
  for (const it of items)
    if (it.sizes[0].height > 0)
      tries *= it.sizes.reduce((t, s) => t + columns - Math.min(s.span, columns) + 1, 0);
  const all = tries <= MOST;
  let best: { boxes: PackBox[]; height: number; cost: number } | undefined;

  const walk = (i: number, tops: number[], boxes: PackBox[]): void => {
    if (i === items.length) {
      const height = Math.max(0, Math.max(...tops) - gap);
      const out = boxes.map((b) => ({ ...b }));
      const holes = stretch(out, items, height, gap) + unused(out, columns) * height;
      // A lower page first, then no holes, then little stretching.
      const pull = out.reduce(
        (t, b) => t + (b.height ? ((b.fill - b.height) ** 2 / b.height) * b.span : 0),
        0,
      );
      // Between equals, the first sections stay on the left.
      let rank = 0;
      const order = out.reduce(
        (t, b) => (b.height && b.span < columns ? t + (b.col * 20) / 4 ** rank++ : t),
        0,
      );
      const cost = height * columns + holes * 2 + pull + order;
      if (!best || cost < best.cost - 0.01) best = { boxes: out, height, cost };
      return;
    }
    if (items[i].sizes[0].height <= 0) {
      walk(i + 1, tops, [...boxes, { col: 0, span: 1, y: 0, height: 0, fill: 0 }]);
      return;
    }
    let spots: PackBox[] = [];
    for (const s of items[i].sizes) {
      const span = Math.min(Math.max(1, s.span), columns);
      for (let col = 0; col + span <= columns; col++) {
        const y = Math.max(...tops.slice(col, col + span));
        spots.push({ col, span, y, height: s.height, fill: s.height });
      }
      if (!all) break;
    }
    if (!all) spots = [spots.reduce((a, b) => (b.y < a.y - 1 ? b : a))];
    for (const b of spots) {
      const next = tops.map((t, c) =>
        c >= b.col && c < b.col + b.span ? b.y + b.height + gap : t,
      );
      walk(i + 1, next, [...boxes, b]);
    }
  };
  walk(0, new Array<number>(columns).fill(0), []);
  return { boxes: best!.boxes, height: best!.height };
}
