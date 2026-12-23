import { css, html, nothing } from "lit";
import { IridiaCard, type BaseConfig, type CardInfo } from "../core/card";
import { fire, type CardConfig } from "../core/ha";
import { layer, type PopupConfig } from "../core/layer";
import { lookOptions, shell } from "../core/looks";
import { choice, flag, icon, number, text } from "../core/options";

interface Config extends BaseConfig {
  hash: string;
  mode: PopupConfig["mode"];
  columns: number;
  max_columns: number;
  width?: number;
  close_after?: number;
  close_outside: boolean;
  cards: CardConfig[];
}

export class IridiaPopup extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-popup",
    name: "Iridia Pop-up",
    description: "Cards that open over the page. Shows on the dashboard only while you edit it.",
    options: [
      text("hash", "Address", {
        required: true,
        help: "For example #lights. Any card opens it with the action Navigate and this address.",
      }),
      text("title", "Title"),
      icon(),
      choice(
        "mode",
        "Opens as",
        [
          ["auto", "Automatic (sheet on a phone, window elsewhere)"],
          ["sheet", "Sheet from below"],
          ["center", "Window in the middle"],
          ["side", "Panel at the side"],
          ["full", "Full screen"],
        ],
        "auto",
      ),
      number("columns", "Cards next to each other", 1, 6, { default: 1 }),
      number("max_columns", "Columns when too long", 1, 4, {
        default: 2,
        help: "A pop-up that is taller than the screen spreads over this many columns if there is room. 1 turns it off.",
      }),
      number("width", "Width", 240, 2000, { unit: "px" }),
      number("close_after", "Close after", 0, 3600, { unit: "s", help: "Empty: stays open." }),
      flag("close_outside", "A tap outside closes it", true),
      ...lookOptions.filter((o) => o.name !== "shadow" && o.name !== "padding"),
      { name: "cards", label: "Cards inside", selector: { cards: {} } },
    ],
    stub: () => ({ hash: "#popup", title: "Pop-up", cards: [] }),
    grid: { columns: 6, rows: "auto" },
  };

  /** Lets Home Assistant keep the card alive while it takes no space. */
  connectedWhileHidden = true;

  private hash = "";

  protected watched(): string[] {
    return [];
  }

  protected configured(): void {
    if (this.hash) layer().unregister(this.hash, this);
    this.hash = `#${this.config.hash.replace(/^#/, "")}`;
    this.join();
  }

  connectedCallback(): void {
    super.connectedCallback();
    if (this.config) this.join();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    layer().unregister(this.hash, this);
  }

  private join(): void {
    if (this.isConnected) layer().register(this.hash, this.config, this);
  }

  protected willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    const hide = !this.preview;
    if (this.hidden !== hide) {
      this.hidden = hide;
      fire(this, "card-visibility-changed", { value: !hide });
    }
  }

  protected render(): unknown {
    if (!this.preview) return nothing;
    const n = this.config.cards?.length ?? 0;
    return html`<ha-card>
      <div class="edit">
        <ha-icon .icon=${this.config.icon ?? "mdi:arrange-bring-forward"}></ha-icon>
        <span>
          <b>${this.config.title ?? "Pop-up"}</b>
          <span class="soft">${this.hash} · ${n === 1 ? "1 card" : `${n} cards`}</span>
        </span>
        <button
          class="pill"
          @click=${() => layer().open(this.config, { source: this, hass: this.hass })}
        >
          Open
        </button>
      </div>
    </ha-card>`;
  }

  protected body(): unknown {
    return nothing;
  }

  getCardSize(): number {
    return this.preview ? 1 : 0;
  }

  static styles = [
    shell,
    css`
      .edit {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .edit > span {
        flex: 1;
        display: grid;
      }
    `,
  ];
}
