import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import type { Tappable } from "./actions";
import { IridiaCard, type BaseConfig } from "./card";
import type { Option } from "./options";
import { RANGES, type Range } from "./series";

const RELOAD_MS = 5 * 60_000;

const RANGE_KEYS: Range[] = ["today", "6h", "24h", "3d", "7d", "30d", "90d", "1y"];

/** The words on a small button: "24 h" instead of "24 hours". */
export const shortRange = (r: Range): string =>
  r === "today" ? "Today" : r.replace(/^(\d+)(\w)$/, "$1 $2");

/** The options for "which time", with buttons on the card to change it. */
export function rangeOptions(first: Range, some: Range[], keys = RANGE_KEYS): Option[] {
  const options = keys.map((value) => ({ value, label: RANGES[value].label }));
  return [
    {
      name: "range",
      label: "Time shown first",
      selector: { select: { mode: "dropdown", options } },
      default: first,
    },
    {
      name: "ranges",
      label: "Times to choose from",
      selector: { select: { multiple: true, mode: "list", options } },
      default: some,
      when: (c) => c.range_buttons !== false,
    },
  ];
}

/** A row of buttons of which one is chosen. */
export const segments = <T extends string>(
  label: string,
  all: readonly (readonly [value: T, short: string, long?: string])[],
  chosen: T,
  choose: (value: T) => void,
): TemplateResult =>
  html`<div class="seg" role="group" aria-label=${label}>
    ${all.map(
      ([value, short, long]) =>
        html`<button
          aria-pressed=${value === chosen}
          aria-label=${long ?? short}
          @click=${() => choose(value)}
        >
          ${short}
        </button>`,
    )}
  </div>`;

/** A card that reads history: once at the start, again when asked for something else, and every few minutes. */
export abstract class LoadingCard<C extends BaseConfig> extends IridiaCard<C> {
  static properties = {
    ...IridiaCard.properties,
    failed: { state: true },
    at: { state: true },
  };

  protected failed = false;
  /** Where a finger or the mouse is on the graph, from 0 to 1. */
  protected at?: number;
  private loadedFor?: string;
  private run = 0;
  private timer?: ReturnType<typeof setInterval>;

  /** What the history depends on. Another answer means loading again. */
  protected abstract wanted(): string;
  /** Loads, and returns what puts the result on the card. */
  protected abstract fetch(): Promise<() => void>;

  connectedCallback(): void {
    super.connectedCallback();
    this.timer = setInterval(() => {
      if (!document.hidden && this.isConnected) void this.load();
    }, RELOAD_MS);
    if (this.loadedFor !== undefined) void this.load();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.timer);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.hass) return;
    const wanted = this.wanted();
    if (wanted === this.loadedFor) return;
    this.loadedFor = wanted;
    void this.load();
  }

  private async load(): Promise<void> {
    if (!this.hass) return;
    const run = ++this.run;
    try {
      const show = await this.fetch();
      if (run !== this.run) return;
      show();
      this.failed = false;
      this.requestUpdate();
    } catch (err) {
      if (run !== this.run) return;
      console.warn(`[${this.localName}]`, err);
      this.failed = true;
    }
  }

  /** Follows the mouse, or a finger that is dragged sideways, over the part with this class. */
  protected follows(plot: string) {
    const move = (e: PointerEvent): void => {
      const box = this.renderRoot.querySelector(plot)?.getBoundingClientRect();
      if (!box?.width) return;
      const x = (e.clientX - box.left) / box.width;
      this.at = x < -0.02 || x > 1.02 ? undefined : Math.min(1, Math.max(0, x));
    };
    const leave = (): void => {
      this.at = undefined;
    };
    return { move, leave };
  }

  protected ranges(chosen: Range, all: Range[], choose: (r: Range) => void): unknown {
    const some = all.filter((r) => r in RANGES);
    return some.length > 1
      ? segments(
          "Time shown",
          some.map((r) => [r, shortRange(r), RANGES[r].label] as const),
          chosen,
          choose,
        )
      : nothing;
  }
}

export interface Fact {
  label: string;
  text: string;
  unit?: string;
  color: string;
  /** What a tap on it does. */
  item?: Tappable;
}

/** The numbers above a graph, which are its legend as well. */
export const factsCss = css`
  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(74px, 1fr));
    gap: 6px 12px;
  }
  .facts > * {
    border-inline-start: 3px solid var(--c);
    padding-inline-start: 9px;
    border-radius: 2px;
    line-height: 1.25;
  }
  .facts span {
    display: block;
    font-size: 13px;
    color: var(--ir-soft);
  }
  .facts b {
    display: block;
    font-size: 19px;
    font-weight: 600;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .facts small {
    margin-inline-start: 3px;
    font-size: 12px;
    font-weight: 500;
    color: var(--ir-soft);
  }
`;

/** The title bar and the line below it, for cards with buttons to choose a time. */
export const barCss = css`
  .head {
    flex-wrap: wrap;
  }
  .head h3 {
    flex: 999 1 120px;
  }
  /* On a line of its own the buttons take all of it. */
  .head .seg {
    flex: 1 0 auto;
    flex-wrap: nowrap;
    margin: -4px 0;
  }
  .head .seg button {
    flex: 1 1 auto;
    text-align: center;
    padding: 0 11px;
    white-space: nowrap;
  }
  .sum {
    margin: -6px 0 0;
    color: var(--ir-soft);
  }
  .sum b {
    color: var(--ir-ink);
    font-weight: 600;
  }
`;
