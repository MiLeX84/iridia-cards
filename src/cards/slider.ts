import { css, html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { tappable, type Tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import {
  CONTROLS,
  SLIDER_DOMAINS,
  controlOf,
  controlText,
  lightColor,
  snap,
  type Control,
  type ControlKind,
} from "../core/control";
import { domainOf, nameOf, pick } from "../core/ha";
import { readValue } from "../core/format";
import {
  action,
  choice,
  colour,
  entity,
  flag,
  icon,
  items,
  list,
  number,
  text,
  type Options,
} from "../core/options";
import { dim, shell } from "../core/looks";

interface Item extends Tappable {
  entity: string;
  name?: string;
  icon?: string;
  color?: string;
  control?: ControlKind;
  min?: number;
  max?: number;
  step?: number;
}

interface Config extends BaseConfig {
  entities: (Item | string)[];
  layout: "bars" | "columns" | "dial";
  names: boolean;
  values: boolean;
  icons: boolean;
  switch_button: boolean;
  light_color: boolean;
  live: boolean;
  glow: boolean;
  ticks: boolean;
  buttons: boolean;
  current: boolean;
  size?: number;
}

const itemOptions: Options = [
  entity("entity", "Entity", SLIDER_DOMAINS, { required: true }),
  text("name", "Name"),
  icon(),
  colour(),
  choice("control", "What it sets", CONTROLS, "auto"),
  number("min", "Lowest", -1000, 100000, { step: 0.1 }),
  number("max", "Highest", -1000, 100000, { step: 0.1 }),
  number("step", "Step", 0.1, 1000, { step: 0.1 }),
  action("tap_action", "Tap on the name"),
  action("hold_action", "Hold on the name"),
];

const WARMTH = "linear-gradient(to var(--to), #ffb15c, #ffe2b8 45%, #fff 65%, #cfe2ff)";
const HUES = "linear-gradient(to var(--to), red, #ff0, lime, cyan, blue, magenta, red)";

const ICONS: Record<string, string> = {
  light: "mdi:lightbulb",
  cover: "mdi:blinds",
  fan: "mdi:fan",
  media_player: "mdi:volume-high",
  climate: "mdi:thermostat",
  humidifier: "mdi:air-humidifier",
  water_heater: "mdi:water-boiler",
  valve: "mdi:valve",
  number: "mdi:tune-variant",
  input_number: "mdi:tune-variant",
};

export class IridiaSlider extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-slider",
    name: "Iridia Slider",
    description:
      "Flat, upright or round sliders for lights, blinds, fans, volume, heating and numbers.",
    options: [
      ...headOptions,
      list("entities", "Entities", itemOptions, "entity", { required: true, subtitle: "name" }),
      choice(
        "layout",
        "Shape",
        [
          ["bars", "Flat bars"],
          ["columns", "Upright"],
          ["dial", "Round"],
        ],
        "bars",
      ),
      flag("names", "Names", true),
      flag("values", "Values", true),
      flag("icons", "Icons", true),
      flag("switch_button", "On/off button", true, "For blinds: open or close. For players: mute."),
      flag("light_color", "Colour of the light", true, "Fills a light's slider in its own colour."),
      { ...flag("glow", "Glow", true), when: (c) => c.layout === "dial" },
      { ...flag("ticks", "Tick marks", true), when: (c) => c.layout === "dial" },
      { ...flag("buttons", "Plus and minus", true), when: (c) => c.layout === "dial" },
      { ...flag("current", "Measured value", true), when: (c) => c.layout === "dial" },
      flag(
        "live",
        "Set while dragging",
        false,
        "Sends the value during the drag, not only at the end.",
      ),
      ...commonOptions,
      number("size", "Slider size", 30, 400, {
        unit: "px",
        section: "look",
        help: "Height of the bars, or the width of the dial.",
      }),
      ...tapOptions,
    ],
    stub: (hass) => ({
      title: "Lights",
      entities: pick(hass, 3, (e) => domainOf(e.entity_id) === "light"),
    }),
    suggest: (_hass, id) => {
      const d = domainOf(id);
      if (!(SLIDER_DOMAINS as readonly string[]).includes(d)) return null;
      const round = d === "climate" || d === "humidifier" || d === "water_heater";
      return { entities: [id], ...(round ? { layout: "dial" } : {}) };
    },
    grid: { columns: 6, rows: "auto", min_columns: 3 },
  };

  static properties = { ...IridiaCard.properties, pending: { state: true } };

  /** Values set here that the entity has not reported back yet. */
  private pending: Record<string, { v: number; until: number; from?: number }> = {};
  private sent = 0;
  private list: Item[] = [];

  protected configured(): void {
    this.list = items<Item>(this.config.entities);
  }

  protected watched(): string[] {
    return this.list.map((i) => i.entity);
  }

  protected heading(): string | undefined {
    if (this.config.title) return this.config.title;
    const [only] = this.list;
    return this.config.layout === "dial" && this.list.length === 1
      ? (only.name ?? nameOf(this.hass, only.entity))
      : undefined;
  }

  protected defaultIcon(): string | undefined {
    const [first] = this.list;
    return first ? this.icon(first) : undefined;
  }

  private control(i: Item): Control | undefined {
    const c = controlOf(this.hass, i.entity, i.control);
    if (!c) return undefined;
    const p = this.pending[this.key(i)];
    // Keep showing what was set until the entity has moved, or 5 seconds have passed.
    if (p) {
      if (p.until < Date.now() || c.value === p.v || (c.value !== p.from && p.until !== Infinity))
        delete this.pending[this.key(i)];
      else {
        c.value = p.v;
        c.on = p.v > c.min || c.unit !== "%";
      }
    }
    return {
      ...c,
      min: i.min ?? c.min,
      max: i.max ?? c.max,
      step: i.step ?? c.step,
    };
  }

  private key = (i: Item): string => `${i.entity}|${i.control ?? "auto"}`;

  private set(i: Item, v: number, done: boolean): void {
    const real = controlOf(this.hass, i.entity, i.control);
    if (!real) return;
    const from = this.pending[this.key(i)]?.from ?? real.value;
    this.pending = {
      ...this.pending,
      [this.key(i)]: { v, from, until: done ? Date.now() + 5000 : Infinity },
    };
    if (done) {
      real.set(v);
      setTimeout(() => this.requestUpdate(), 5100);
    } else if (this.config.live && Date.now() - this.sent > 250) {
      this.sent = Date.now();
      real.set(v);
    }
  }

  private icon(i: Item): string {
    const own = this.hass?.states[i.entity]?.attributes.icon as string | undefined;
    if (i.control === "color_temp") return i.icon ?? "mdi:thermometer";
    if (i.control === "hue") return i.icon ?? "mdi:palette";
    return i.icon ?? own ?? ICONS[domainOf(i.entity)] ?? "mdi:tune-variant";
  }

  private fill(i: Item): string {
    if (i.color) return this.color(i.color);
    const own = this.config.light_color ? lightColor(this.hass?.states[i.entity]) : undefined;
    return own ?? (domainOf(i.entity) === "light" ? "var(--ir-lights)" : "var(--ir-accent)");
  }

  private range(i: Item, c: Control, vertical: boolean) {
    const scale = i.control === "color_temp" ? WARMTH : i.control === "hue" ? HUES : undefined;
    const col = this.fill(i);
    const style = scale
      ? `--to:${vertical ? "top" : "right"};--range-track:${scale}`
      : `--range-color:${this.dark && !vertical ? dim(col) : col}`;
    const size = this.config.size ? `;height:${this.config.size}px` : "";
    return html`<iridia-range
      style=${style + size}
      .value=${c.value ?? c.min}
      .min=${c.min}
      .max=${c.max}
      .step=${c.step}
      .vertical=${vertical}
      .disabled=${!c.available}
      .off=${!c.on}
      .knob=${!!scale}
      .label=${i.name ?? nameOf(this.hass, i.entity)}
      .text=${controlText(this.hass, c)}
      @slide=${(e: CustomEvent<number>) => this.set(i, e.detail, false)}
      @commit=${(e: CustomEvent<number>) => this.set(i, e.detail, true)}
      >${
        vertical
          ? nothing
          : html`<span class="in ${scale ? "scale" : ""}">
              ${this.config.icons ? html`<ha-icon .icon=${this.icon(i)}></ha-icon>` : nothing}
              ${
                this.config.names
                  ? html`<span class="one">${i.name ?? nameOf(this.hass, i.entity)}</span>`
                  : nothing
              }
              ${this.config.values ? html`<b class="num">${controlText(this.hass, c)}</b>` : nothing}
            </span>`
      }</iridia-range
    >`;
  }

  private missing(i: Item) {
    return this.note(
      this.hass?.states[i.entity]
        ? `${i.entity} has nothing that a slider can set.`
        : `${i.entity} was not found.`,
    );
  }

  /** The icon of the on/off button. None for a second slider of the same light, or if there is nothing to switch. */
  private switchIcon(i: Item, c: Control): string | undefined {
    const second = i.control && !["auto", "brightness"].includes(i.control);
    if (!this.config.switch_button || !c.toggle || second) return undefined;
    switch (domainOf(i.entity)) {
      case "cover":
      case "valve":
        return c.on ? "mdi:arrow-collapse-down" : "mdi:arrow-expand-up";
      case "media_player":
        return c.on ? "mdi:volume-high" : "mdi:volume-off";
      default:
        return "mdi:power";
    }
  }

  private switchLabel(i: Item): string {
    const what = { cover: "open or close", valve: "open or close", media_player: "mute" };
    const word = what[domainOf(i.entity) as keyof typeof what] ?? "on or off";
    return `${i.name ?? nameOf(this.hass, i.entity)}: ${word}`;
  }

  private bar(i: Item) {
    const c = this.control(i);
    if (!c) return this.missing(i);
    const sw = this.switchIcon(i, c);
    if (!sw) return this.range(i, c, false);
    return html`<div class="bar">
      ${this.range(i, c, false)}
      <button
        class="sw ${c.on ? "on" : ""}"
        style="--c:${this.fill(i)}"
        aria-label=${this.switchLabel(i)}
        aria-pressed=${c.on}
        ?disabled=${!c.available}
        ${this.press(tappable(i, { action: "toggle" }))}
      >
        <ha-icon .icon=${sw}></ha-icon>
      </button>
    </div>`;
  }

  private column(i: Item) {
    const c = this.control(i);
    if (!c) return this.missing(i);
    const { names, values, icons } = this.config;
    const sw = this.switchIcon(i, c);
    return html`<div class="col">
      ${this.range(i, c, true)}
      <button
        class="lab"
        style="--c:${this.fill(i)}"
        ${this.press(tappable(i, c.toggle ? { action: "toggle" } : undefined))}
      >
        ${
          sw
            ? html`<span class="sw ${c.on ? "on" : ""}"><ha-icon .icon=${sw}></ha-icon></span>`
            : icons
              ? html`<ha-icon .icon=${this.icon(i)}></ha-icon>`
              : nothing
        }
        ${values ? html`<b class="num">${controlText(this.hass, c)}</b>` : nothing}
        ${names ? html`<span class="one">${i.name ?? nameOf(this.hass, i.entity)}</span>` : nothing}
      </button>
    </div>`;
  }

  private dial(i: Item) {
    const c = this.control(i);
    if (!c) return this.missing(i);
    const e = this.hass?.states[i.entity];
    const d = domainOf(i.entity);
    const now =
      d === "climate" || d === "water_heater"
        ? readValue(this.hass, i.entity, { attribute: "current_temperature" })
        : d === "humidifier"
          ? readValue(this.hass, i.entity, { attribute: "current_humidity" })
          : undefined;
    const { config } = this;
    const nudge = (by: number) => () => {
      const from = c.value ?? c.min;
      this.set(i, snap(from + by * c.step, c), true);
    };
    const mode = d === "climate" ? this.hass?.formatEntityState?.(e!) : undefined;
    return html`<div class="dial">
      <iridia-dial
        style="--dial-color:${this.fill(i)}${config.size ? `;width:min(100%,${config.size}px)` : ""}"
        .value=${c.value}
        .min=${c.min}
        .max=${c.max}
        .step=${c.step}
        .mark=${config.current ? now?.num : undefined}
        .ticks=${config.ticks}
        .glow=${config.glow}
        .disabled=${!c.available}
        .off=${!c.on}
        .label=${i.name ?? nameOf(this.hass, i.entity)}
        .text=${controlText(this.hass, c)}
        @slide=${(ev: CustomEvent<number>) => this.set(i, ev.detail, false)}
        @commit=${(ev: CustomEvent<number>) => this.set(i, ev.detail, true)}
      >
        ${
          this.list.length > 1 && config.names
            ? html`<span class="soft">${i.name ?? nameOf(this.hass, i.entity)}</span>`
            : mode
              ? html`<span class="soft">${mode}</span>`
              : nothing
        }
        ${config.values ? html`<b class="set num">${controlText(this.hass, c)}</b>` : nothing}
        ${
          config.current && now?.available
            ? html`<span class="soft num">Now ${now.text}${c.unit}</span>`
            : nothing
        }
      </iridia-dial>
      ${
        config.buttons
          ? html`<div class="pm">
              <button aria-label="Lower" ?disabled=${!c.available} @click=${nudge(-1)}>
                <ha-icon .icon=${"mdi:minus"}></ha-icon>
              </button>
              ${
                c.toggle
                  ? html`<button
                      aria-label="On or off"
                      aria-pressed=${c.on}
                      ?disabled=${!c.available}
                      @click=${c.toggle}
                    >
                      <ha-icon .icon=${"mdi:power"}></ha-icon>
                    </button>`
                  : nothing
              }
              <button aria-label="Higher" ?disabled=${!c.available} @click=${nudge(1)}>
                <ha-icon .icon=${"mdi:plus"}></ha-icon>
              </button>
            </div>`
          : nothing
      }
    </div>`;
  }

  protected body(): unknown {
    if (!this.list.length) return this.note("Add an entity to this slider.");
    const { layout } = this.config;
    const draw = (i: Item) =>
      layout === "columns" ? this.column(i) : layout === "dial" ? this.dial(i) : this.bar(i);
    return html`<div class="list ${layout}" style="--n:${this.list.length}">
      ${repeat(this.list, this.key, draw)}
    </div>`;
  }

  getCardSize(): number {
    return this.config.layout === "bars" ? 1 + this.list.length : 5;
  }

  static styles = [
    shell,
    css`
      .list {
        display: grid;
        gap: 10px;
      }
      .columns {
        grid-template-columns: repeat(var(--n), minmax(0, 1fr));
        gap: 12px;
      }
      .list.dial {
        grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
        gap: 18px;
      }
      .bar {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 8px;
      }
      .sw {
        display: grid;
        place-items: center;
        width: 54px;
        min-height: 44px;
        border-radius: var(--ir-inner);
        background: var(--ir-track);
        color: var(--ir-ink);
        transition: background 0.2s;
      }
      .sw.on {
        background: var(--c);
        color: #1d1408;
      }
      .sw:disabled {
        opacity: 0.5;
      }
      .lab .sw {
        width: 48px;
        height: 48px;
        margin-bottom: 4px;
        border-radius: 50%;
      }
      .lab .sw ha-icon {
        color: inherit;
      }
      .in {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 15px;
        font-weight: 600;
        color: var(--ir-ink);
      }
      :host(:not([light])) .in:not(.scale) {
        text-shadow: 0 1px 2px rgb(0 0 0 / 0.4);
      }
      .in b {
        margin-inline-start: auto;
        padding-inline-start: 8px;
        white-space: nowrap;
      }
      .in.scale {
        color: #10262e;
      }
      .col {
        display: grid;
        gap: 6px;
        justify-items: center;
      }
      .col iridia-range {
        width: 100%;
        max-width: 78px;
        border-radius: min(24px, var(--ir-radius));
      }
      .lab {
        display: grid;
        justify-items: center;
        width: 100%;
        min-height: 44px;
        border-radius: 12px;
        font-size: 14px;
        text-align: center;
      }
      .lab span {
        max-width: 100%;
        color: var(--ir-soft);
      }
      .lab ha-icon {
        color: var(--ir-soft);
      }
      .set {
        font-size: 42px;
        line-height: 1.05;
        font-weight: 600;
      }
      @container (max-width: 210px) {
        .set {
          font-size: 32px;
        }
      }
      .pm {
        display: flex;
        justify-content: center;
        gap: 14px;
        margin-top: 4px;
      }
      .pm button {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background: var(--ir-track);
        display: grid;
        place-items: center;
      }
      .pm [aria-pressed="true"] {
        color: var(--ir-accent-text);
      }
      .pm button:disabled {
        opacity: 0.5;
      }
    `,
  ];
}
