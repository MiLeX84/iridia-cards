import { LitElement, css, html, nothing } from "lit";
import type { CardInfo } from "./card";
import { cardHelpers } from "./create";
import { fire, type CardConfig, type Hass } from "./ha";
import {
  expandLists,
  isList,
  shortenLists,
  withDefaults,
  withoutDefaults,
  type Option,
  type Options,
  type Section,
} from "./options";

const SECTIONS: [Section, string, string][] = [
  ["power", "Values, cables and texts", "mdi:transit-connection-variant"],
  ["house", "The house", "mdi:home-edit-outline"],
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
      const small = list.filter((o) => id !== "behaviour" && !isList(o));
      const wide = list.filter((o) => !small.includes(o));
      return [
        {
          name: "",
          type: "expandable",
          flatten: true,
          title,
          icon,
          expanded: id === "show",
          schema: [
            ...(small.length
              ? [{ name: "", type: "grid", column_min_width: "190px", schema: small.map(field) }]
              : []),
            ...wide.map(field),
          ],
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
    at: { state: true },
    older: { state: true },
  };

  hass?: Hass;
  lovelace?: unknown;
  info!: CardInfo;
  private config?: CardConfig;
  private loaded = false;
  private stack?: StackEditor;
  private stackKey = "";
  /** Which entry of a list the card editor is for, such as one room. */
  private at = 0;
  /** The config before a starter replaced a part of it. */
  private older?: CardConfig;

  setConfig(config: CardConfig): void {
    this.config = config;
  }

  connectedCallback(): void {
    super.connectedCallback();
    void ready(this.hasCards()).then(() => (this.loaded = true));
  }

  private hasCards(): boolean {
    return this.info.options.some((o) => "cards" in o.selector) || !!this.cardList();
  }

  /** A list whose entries hold cards of their own, such as the rooms. */
  private cardList(): (Option & { fields: Options }) | undefined {
    return this.info.options
      .filter(isList)
      .find((o) => o.fields.some((f) => "cards" in f.selector));
  }

  private entries(list: Option): Record<string, unknown>[] {
    const all = expandLists(this.info.options, this.config ?? {})[list.name];
    return Array.isArray(all) ? (all as Record<string, unknown>[]) : [];
  }

  private readCards(): CardConfig[] {
    const list = this.cardList();
    const from = list ? this.entries(list)[this.at] : this.config;
    return (from?.cards as CardConfig[] | undefined) ?? [];
  }

  private writeCards(cards: CardConfig[]): void {
    const list = this.cardList();
    if (!list) return this.emit({ ...this.config, cards });
    const entries = this.entries(list).map((e, i) => {
      const { cards: _old, ...rest } = e;
      return i !== this.at ? e : cards.length ? { ...rest, cards } : rest;
    });
    this.emit({ ...this.config, [list.name]: entries });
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
        this.writeCards(cards);
      });
    }
    this.stack.hass = this.hass;
    this.stack.lovelace = this.lovelace;
    const cards = this.readCards();
    if (JSON.stringify(cards) !== this.stackKey) {
      this.stackKey = JSON.stringify(cards);
      this.stack.setConfig({ type: "vertical-stack", cards });
    }
    const list = this.cardList();
    return list
      ? this.perEntry(list)
      : html`<h4>Cards inside</h4>
          ${this.stack}`;
  }

  /** Buttons to choose an entry of the list, with the editor of its cards below. */
  private perEntry(list: Option & { fields: Options }): unknown {
    const entries = this.entries(list);
    const what = list.fields.find((f) => "cards" in f.selector)!;
    if (!entries.length)
      return html`<h4>${what.label}</h4>
        <p>${list.help}</p>
        <button
          class="fill"
          @click=${() =>
            this.hass &&
            this.emit({
              ...this.config,
              [list.name]: list.fill?.(this.hass, this.config ?? {}) ?? [],
            })}
        >
          List them, to change each one
        </button>`;
    if (this.at >= entries.length) this.at = 0;
    const name = (e: Record<string, unknown>) =>
      e.name ?? this.hass?.areas?.[String(e.area)]?.name ?? e.area ?? "?";
    return html`<h4>${what.label}</h4>
      <p>${what.help}</p>
      <div class="pickers">
        ${entries.map(
          (e, i) =>
            html`<button
              aria-pressed=${i === this.at}
              @click=${() => {
                this.at = i;
                // A fresh editor, so nothing of the other entry stays selected.
                this.stack = undefined;
                this.stackKey = "";
              }}
            >
              ${name(e)}${Array.isArray(e.cards) ? ` (${e.cards.length})` : ""}
            </button>`,
        )}
      </div>
      ${this.stack}`;
  }

  /** Beginnings to choose from, and lists that can be written out to change them. */
  private helpers(): unknown {
    const { starters, options } = this.info;
    const data: Record<string, unknown> = withDefaults(options, { ...this.config });
    const empty = options.filter(
      (o): o is Option & { fields: Options } =>
        isList(o) &&
        !!o.fill &&
        !o.fields.some((f) => "cards" in f.selector) &&
        !(data[o.name] as unknown[] | undefined)?.length,
    );
    return html`${
      starters
        ? html`<h4>Start with</h4>
            <div class="pickers">
              ${starters.list.map(
                (s) =>
                  html`<button
                    @click=${() => {
                      const old = this.config!;
                      const kept = Object.entries(old).filter(([k]) => !starters.keys.includes(k));
                      this.emit({ ...Object.fromEntries(kept), ...s.config });
                      this.older ??= old;
                    }}
                  >
                    ${s.name}
                  </button>`,
              )}
              ${
                this.older
                  ? html`<button
                      class="undo"
                      @click=${() => {
                        const old = this.older!;
                        const only = (c: CardConfig, mine: boolean) =>
                          Object.entries(c).filter(([k]) => starters.keys.includes(k) === mine);
                        this.config = Object.fromEntries([
                          ...only(this.config!, false),
                          ...only(old, true),
                        ]) as CardConfig;
                        this.older = undefined;
                        fire(this, "config-changed", { config: this.config });
                      }}
                    >
                      Back to mine
                    </button>`
                  : nothing
              }
            </div>`
        : nothing
    }
    ${
      empty.length
        ? html`<h4>Fill in, to change each one</h4>
            <div class="pickers">
              ${empty.map(
                (o) =>
                  html`<button
                    @click=${() =>
                      this.hass &&
                      this.emit({ ...this.config, [o.name]: o.fill!(this.hass, data) })}
                  >
                    ${o.label}
                  </button>`,
              )}
            </div>`
        : nothing
    }`;
  }

  protected render(): unknown {
    if (!this.config || !this.loaded) return nothing;
    const data = expandLists(this.info.options, withDefaults(this.info.options, this.config));
    const options = {
      ...this.info,
      options: this.info.options.filter((o) => !("cards" in o.selector)),
    };
    // The form comes first when the cards belong to an entry that is made in the form.
    const perEntry = !!this.cardList();
    return html`${this.helpers()} ${perEntry ? nothing : this.cardsEditor()}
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
      ></ha-form>
      ${perEntry ? this.cardsEditor() : nothing}`;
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
    ha-form + h4 {
      margin-top: 24px;
    }
    p {
      margin: 0 0 12px;
      color: var(--secondary-text-color);
    }
    .pickers {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    button {
      min-height: 40px;
      padding: 0 16px;
      font: inherit;
      color: var(--primary-text-color);
      background: none;
      border: 1px solid var(--divider-color);
      border-radius: 20px;
      cursor: pointer;
    }
    .undo {
      border-color: var(--primary-color);
    }
    button[aria-pressed="true"] {
      color: var(--text-primary-color, #fff);
      background: var(--primary-color);
      border-color: transparent;
    }
  `;
}

export function createEditor(info: CardInfo): HTMLElement {
  const el = document.createElement("iridia-editor") as IridiaEditor;
  el.info = info;
  return el;
}
