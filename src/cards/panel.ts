import { css, html, nothing } from "lit";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import type { CardConfig } from "../core/ha";
import { shell } from "../core/looks";
import { choice, flag, number } from "../core/options";

interface Config extends BaseConfig {
  cards: CardConfig[];
  layout: "grid" | "tabs" | "fold" | "swipe";
  columns: number;
  open: boolean;
  bare: boolean;
}

export class IridiaPanel extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-panel",
    name: "Iridia Panel",
    description:
      "Puts any cards together on one surface: in a grid, as tabs, folded away or to swipe.",
    options: [
      ...headOptions,
      choice(
        "layout",
        "Arranged as",
        [
          ["grid", "Grid"],
          ["tabs", "Tabs"],
          ["fold", "Folds open"],
          ["swipe", "Swipe sideways"],
        ],
        "grid",
        { help: "Tabs are named after the title of each card." },
      ),
      number("columns", "Cards next to each other", 1, 6, { default: 1 }),
      { ...flag("open", "Open at first", false), when: (c) => c.layout === "fold" },
      flag("bare", "No background on the cards inside", true, "For Iridia cards."),
      ...commonOptions,
      { name: "cards", label: "Cards inside", selector: { cards: {} } },
      ...tapOptions,
    ],
    stub: () => ({ title: "Panel", cards: [] }),
    grid: { columns: 12, rows: "auto" },
  };

  static properties = { ...IridiaCard.properties, tab: { state: true }, unfolded: { state: true } };

  private tab = 0;
  private unfolded?: boolean;
  private inner: CardConfig[] = [];

  protected configured(): void {
    this.inner = (this.config.cards ?? []).map((c) =>
      this.config.bare && c.type?.startsWith("custom:iridia-") && !c.look
        ? { ...c, look: "none", ...(this.config.layout === "tabs" ? { header: false } : {}) }
        : c,
    );
    this.tab = Math.min(this.tab, Math.max(0, this.inner.length - 1));
  }

  protected watched(): string[] {
    return [];
  }

  /** The cards inside need every change, so this card never skips one. */
  protected shouldUpdate(changed: Map<string, unknown>): boolean {
    super.shouldUpdate(changed);
    return !!this.config;
  }

  private get isOpen(): boolean {
    return this.unfolded ?? this.config.open;
  }

  protected heading(): string | undefined {
    return this.config.title ?? (this.config.layout === "fold" ? "More" : undefined);
  }

  protected extra(): unknown {
    if (this.config.layout !== "fold") return nothing;
    return html`<button
      class="icon fold ${this.isOpen ? "open" : ""}"
      aria-expanded=${this.isOpen}
      aria-label=${this.isOpen ? "Fold" : "Unfold"}
      @click=${() => (this.unfolded = !this.isOpen)}
    >
      <ha-icon .icon=${"mdi:chevron-down"}></ha-icon>
    </button>`;
  }

  private list(cards: CardConfig[], cols = this.config.columns) {
    return html`<iridia-card-list
      .hass=${this.hass}
      .cards=${cards}
      .columns=${cols}
      .preview=${this.preview}
    ></iridia-card-list>`;
  }

  protected body(): unknown {
    const { layout } = this.config;
    if (!this.inner.length) return this.note("Add cards to this panel.");
    if (layout === "tabs") {
      const name = (c: CardConfig, i: number) =>
        String(c.title ?? c.name ?? c.heading ?? `Tab ${i + 1}`);
      return html`<div class="seg" role="tablist">
          ${this.inner.map(
            (c, i) =>
              html`<button
                role="tab"
                aria-selected=${i === this.tab}
                @click=${() => (this.tab = i)}
              >
                ${name(c, i)}
              </button>`,
          )}
        </div>
        ${this.inner.map(
          (c, i) => html`<div role="tabpanel" ?hidden=${i !== this.tab}>${this.once(c, i)}</div>`,
        )}`;
    }
    if (layout === "fold") return this.isOpen ? this.list(this.inner) : nothing;
    if (layout === "swipe")
      return html`<div class="swipe" tabindex="0">
        ${this.inner.map((c) => html`<div>${this.list([c], 1)}</div>`)}
      </div>`;
    return this.list(this.inner);
  }

  private visited = new Set<number>();

  /** A tab's card is made when it is first opened, and then kept. */
  private once(c: CardConfig, i: number) {
    if (i === this.tab) this.visited.add(i);
    return this.visited.has(i) ? this.list([c], 1) : nothing;
  }

  getCardSize(): number {
    return 2 + 3 * this.inner.length;
  }

  static styles = [
    shell,
    css`
      [hidden] {
        display: none;
      }
      .body:empty {
        display: none;
      }
      .fold ha-icon {
        transition: rotate 0.2s;
      }
      .fold.open ha-icon {
        rotate: 180deg;
      }
      .swipe {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: 100%;
        gap: 12px;
        overflow-x: auto;
        scroll-snap-type: x mandatory;
        overscroll-behavior-x: contain;
        scrollbar-width: none;
      }
      .swipe > div {
        scroll-snap-align: start;
      }
    `,
  ];
}
