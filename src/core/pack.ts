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

/** A page with a larger empty share than this is worth another order or narrower sections. */
export const HOLEY = 0.02;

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

/**
 * Orders to place the sections in. A wide section may wait until the one or two sections after it
 * are placed, so that a narrow one before it does not stand alone in its row. The full-width
 * sections at the top of a page never wait.
 */
function orders(items: PackItem[], columns: number): number[][] {
  const seen = items.map((_, i) => i).filter((i) => items[i].sizes[0].height > 0);
  const hidden = items.map((_, i) => i).filter((i) => items[i].sizes[0].height <= 0);
  const wide = (i: number): boolean => items[i].sizes[0].span > 1;
  const first = seen.findIndex((i) => items[i].sizes[0].span < columns);
  let out = [seen];
  for (const w of seen.filter((i, at) => wide(i) && first >= 0 && at > first))
    out = out.flatMap((o) => {
      const at = o.indexOf(w);
      const more = [o];
      for (let by = 1; by <= 2 && at + by < o.length && !wide(o[at + by]); by++)
        more.push([...o.slice(0, at), ...o.slice(at + 1, at + 1 + by), w, ...o.slice(at + 1 + by)]);
      return more;
    });
  return out.map((o) => [...o, ...hidden]);
}

export interface Packed {
  boxes: PackBox[];
  height: number;
  /** Share of the page that stays empty, 0 to 1. */
  empty: number;
  /** Lower is better. */
  cost: number;
}

export function pack(items: PackItem[], columns: number, gap: number, reorder = false): Packed {
  let tries = 1;
  for (const it of items)
    if (it.sizes[0].height > 0)
      tries *= it.sizes.reduce((t, s) => t + columns - Math.min(s.span, columns) + 1, 0);
  const all = tries <= MOST;
  const plain = items.map((_, i) => i);
  let ways = reorder && all ? orders(items, columns) : [plain];
  if (ways.length * tries > MOST) ways = [plain];
  let best: Packed | undefined;
  let way = plain;

  const walk = (n: number, tops: number[], boxes: PackBox[]): void => {
    if (n === items.length) {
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
      const order = way.reduce((t, i, at) => {
        const b = out[i];
        const moved = b.height && i > at ? 40 * (i - at) : 0;
        return b.height && b.span < columns ? t + moved + (b.col * 20) / 4 ** rank++ : t + moved;
      }, 0);
      const cost = height * columns + holes * 2 + pull + order;
      if (!best || cost < best.cost - 0.01)
        best = { boxes: out, height, empty: height ? holes / (height * columns) : 0, cost };
      return;
    }
    const i = way[n];
    const put = (b: PackBox): PackBox[] => {
      const next = [...boxes];
      next[i] = b;
      return next;
    };
    if (items[i].sizes[0].height <= 0) {
      walk(n + 1, tops, put({ col: 0, span: 1, y: 0, height: 0, fill: 0 }));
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
      walk(n + 1, next, put(b));
    }
  };
  for (way of ways) walk(0, new Array<number>(columns).fill(0), new Array<PackBox>(items.length));
  return best!;
}

/**
 * Keeps a page from shaking. A page about as tall as the window can loop: the scrollbar appears,
 * the page gets narrower, its layout changes height, the scrollbar goes, the page gets wider again.
 * Once a width comes straight back, the narrower of the two is used until the width really changes.
 */
export class SteadyWidth {
  private seen: { width: number; at: number }[] = [];
  private loop?: [narrow: number, wide: number];

  next(width: number, now: number): number {
    if (this.loop?.includes(width)) return this.loop[0];
    this.loop = undefined;
    const last = this.seen.at(-1);
    const before = this.seen.length > 1 ? this.seen[0] : undefined;
    if (last?.width === width) return width;
    if (
      last &&
      before?.width === width &&
      now - before.at < 1000 &&
      Math.abs(last.width - width) <= 40
    ) {
      this.loop = [Math.min(width, last.width), Math.max(width, last.width)];
      this.seen = [];
      return this.loop[0];
    }
    this.seen = [...this.seen, { width, at: now }].slice(-2);
    return width;
  }
}
