import { LitElement, css, html, nothing } from "lit";
import type { CardInfo } from "./card";
import { cardHelpers } from "./create";
import { fire, type CardConfig, type Hass } from "./ha";
import {
  expandLists,
  shortenLists,
  withDefaults,
  withoutDefaults,
  type Option,
  type Section,
} from "./options";

const SECTIONS: [Section, string, string][] = [
  ["show", "What to show", "mdi:toggle-switch-outline"],
  ["look", "Look", "mdi:palette-outline"],
  ["behaviour", "Taps", "mdi:gesture-tap"],
];

const field = (o: Option) => ({
  name: o.name,
  label: o.label,
  help: o.help,
  required: o.required,
  selector: o.selector,
});

/** The form for one card: main options on top, the rest in folded groups. */
export function schemaOf(info: CardInfo, config: Record<string, unknown>): unknown[] {
  const shown = info.options.filter((o) => !o.yaml && (!o.when || o.when(config)));
  return [
    ...shown.filter((o) => (o.section ?? "content") === "content").map(field),
    ...SECTIONS.flatMap(([id, title, icon]) => {
      const list = shown.filter((o) => o.section === id);
      if (!list.length) return [];
      const grid = id !== "behaviour";
      return [
        {
          name: "",
          type: "expandable",
          flatten: true,
          title,
          icon,
          expanded: id === "show",
          schema: grid
            ? [{ name: "", type: "grid", column_min_width: "190px", schema: list.map(field) }]
            : list.map(field),
        },
      ];
    }),
  ];
}

/** Loads Home Assistant's form and card-list elements, which it only fetches when needed. */
async function ready(cards: boolean): Promise<void> {
  const helpers = await cardHelpers();
  const load = async (config: CardConfig) => {
    const tag = helpers?.createCardElement(config).localName;
    if (!tag?.includes("-") || tag === "hui-error-card") return;
    // Some cards are fetched only now, so the class can arrive later than the element.
    const wait = new Promise<undefined>((done) => setTimeout(done, 5000));
    const cls = (await Promise.race([customElements.whenDefined(tag), wait])) as unknown as
      { getConfigElement?(): Promise<unknown> } | undefined;
    await cls?.getConfigElement?.();
  };
  if (!customElements.get("ha-form")) await load({ type: "entities", entities: [] });
  if (cards && !customElements.get("hui-stack-card-editor"))
    await load({ type: "vertical-stack", cards: [] });
}

type StackEditor = HTMLElement & Record<string, unknown> & { setConfig(c: CardConfig): void };

export class IridiaEditor extends LitElement {
  static properties = {
    hass: { attribute: false },
    lovelace: { attribute: false },
    config: { state: true },
    loaded: { state: true },
  };

  hass?: Hass;
  lovelace?: unknown;
  info!: CardInfo;
  private config?: CardConfig;
  private loaded = false;
  private stack?: StackEditor;
  private stackKey = "";

  setConfig(config: CardConfig): void {
    this.config = config;
  }

  connectedCallback(): void {
    super.connectedCallback();
    void ready(this.hasCards()).then(() => (this.loaded = true));
  }

  private hasCards(): boolean {
    return this.info.options.some((o) => "cards" in o.selector);
  }

  private emit(next: Record<string, unknown>): void {
    const { options } = this.info;
    const short = shortenLists(options, withoutDefaults(options, next));
    // Keeps the order the user wrote, with new options at the end.
    const order = [...Object.keys(this.config ?? {}), ...options.map((o) => o.name)];
    const at = (key: string) => order.indexOf(key) + 1 || order.length + 1;
    const config = Object.fromEntries(
      Object.entries(short).sort(([a], [b]) => at(a) - at(b)),
    ) as CardConfig;
    if (JSON.stringify(config) === JSON.stringify(this.config)) return;
    this.config = config;
    fire(this, "config-changed", { config });
  }

  /** Home Assistant's own editor for a stack of cards, for cards that hold cards. */
  private cardsEditor(): unknown {
    if (!this.hasCards() || !customElements.get("hui-stack-card-editor")) return nothing;
    if (!this.stack) {
      this.stack = document.createElement("hui-stack-card-editor") as StackEditor;
      this.stack.addEventListener("config-changed", (ev) => {
        ev.stopPropagation();
        const cards = (ev as CustomEvent<{ config: { cards: CardConfig[] } }>).detail.config.cards;
        this.stackKey = JSON.stringify(cards);
        this.emit({ ...this.config, cards });
      });
    }
    this.stack.hass = this.hass;
    this.stack.lovelace = this.lovelace;
    const cards = (this.config?.cards as CardConfig[] | undefined) ?? [];
    if (JSON.stringify(cards) !== this.stackKey) {
      this.stackKey = JSON.stringify(cards);
      this.stack.setConfig({ type: "vertical-stack", cards });
    }
    return html`<h4>Cards inside</h4>
      ${this.stack}`;
  }

  protected render(): unknown {
    if (!this.config || !this.loaded) return nothing;
    const data = expandLists(this.info.options, withDefaults(this.info.options, this.config));
    const options = {
      ...this.info,
      options: this.info.options.filter((o) => !("cards" in o.selector)),
    };
    return html`${this.cardsEditor()}
      <ha-form
        .hass=${this.hass}
        .data=${data}
        .schema=${schemaOf(options, data)}
        .computeLabel=${(s: { label?: string; title?: string }) => s.label ?? s.title ?? ""}
        .computeHelper=${(s: { help?: string }) => s.help}
        @value-changed=${(ev: CustomEvent<{ value: Record<string, unknown> }>) => {
          ev.stopPropagation();
          this.emit(ev.detail.value);
        }}
      ></ha-form>`;
  }

  static styles = css`
    :host {
      display: block;
    }
    hui-stack-card-editor {
      display: block;
      margin-bottom: 24px;
    }
    h4 {
      margin: 0 0 8px;
      font-weight: 500;
    }
  `;
}

export function createEditor(info: CardInfo): HTMLElement {
  const el = document.createElement("iridia-editor") as IridiaEditor;
  el.info = info;
  return el;
}
