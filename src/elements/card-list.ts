import { LitElement, css, html, type PropertyValues } from "lit";
import type { CardConfig, CardElement, Hass } from "../core/ha";
import { createCard } from "../core/create";

/**
 * Cards from their configs, in a grid. Used inside pop-ups and panels.
 * `grid_options.columns` (of 12) of a card works as in a sections view.
 */
export class IridiaCardList extends LitElement {
  static properties = {
    hass: { attribute: false },
    cards: { attribute: false },
    columns: { type: Number },
    preview: { type: Boolean },
    made: { state: true },
  };

  hass?: Hass;
  cards: CardConfig[] = [];
  columns = 1;
  preview = false;
  private made: CardElement[] = [];
  private key = "";
  private run = 0;

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("cards") || changed.has("preview")) {
      const key = JSON.stringify([this.cards, this.preview]);
      if (key !== this.key) {
        this.key = key;
        void this.make();
      }
    }
    if (changed.has("hass")) for (const el of this.made) el.hass = this.hass;
  }

  private async make(): Promise<void> {
    const run = ++this.run;
    const made = await Promise.all(this.cards.map((c) => createCard(c, this.hass, this.preview)));
    if (run !== this.run) return;
    for (const el of made) el.hass = this.hass;
    this.made = made;
  }

  protected render(): unknown {
    const each = 12 / Math.max(1, Math.min(12, this.columns));
    return html`<div class="all">
      ${this.made.map((el, i) => {
        const own = (this.cards[i]?.grid_options as { columns?: number | "full" } | undefined)
          ?.columns;
        const span = own === "full" ? 12 : Math.min(12, own ?? each);
        return html`<div class="one" style="--span:${span}">${el}</div>`;
      })}
    </div>`;
  }

  static styles = css`
    :host {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: var(--ir-gap, 12px);
      grid-auto-rows: max-content;
      align-content: start;
      container-type: inline-size;
    }
    .all {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      gap: inherit;
      grid-auto-rows: max-content;
    }
    .one {
      grid-column: span var(--span);
      min-width: 0;
    }
    .one:not(:has(> :not([hidden]))) {
      display: none;
    }
    /* A long pop-up on a wide screen: columns of about the same height. */
    :host([spread]) .all {
      display: block;
      columns: var(--spread, 2);
      column-gap: var(--ir-gap, 12px);
      margin-bottom: calc(var(--ir-gap, 12px) * -1);
    }
    :host([spread]) .one {
      break-inside: avoid;
      padding-bottom: var(--ir-gap, 12px);
    }
  `;
}
