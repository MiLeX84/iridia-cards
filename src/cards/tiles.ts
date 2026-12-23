import { css, html, nothing } from "lit";
import { canTap, tappable, type Gesture, type Tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { lightColor } from "../core/control";
import { formatRelative, readValue } from "../core/format";
import { domainOf, isUnavailable, nameOf, pick } from "../core/ha";
import { shell } from "../core/looks";
import {
  action,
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
import {
  canRun,
  canToggle,
  iconOf,
  isActive,
  isStateful,
  matchRule,
  ruleOptions,
  type Rule,
} from "../core/tone";

interface Item extends Tappable {
  entity: string;
  name?: string;
  icon?: string;
  color?: string;
  attribute?: string;
  unit?: string;
  decimals?: number;
  bar?: boolean;
  bar_max?: number;
  wide?: boolean;
  rules?: Rule[];
  confirm?: boolean;
}

interface Config extends BaseConfig {
  entities: (Item | string)[];
  columns?: number;
  icons: boolean;
  names: boolean;
  values: boolean;
  last_changed: boolean;
  color_when_on: boolean;
  vertical: boolean;
  lock: boolean;
}

const itemOptions: Options = [
  entity("entity", "Entity", undefined, { required: true }),
  text("name", "Name"),
  icon(),
  colour(),
  text("attribute", "Attribute", { help: "Shows an attribute instead of the state." }),
  text("unit", "Unit"),
  number("decimals", "Decimals", 0, 5),
  { ...flag("bar", "Bar under the value", false), section: "content" },
  number("bar_max", "Bar is full at", 0, 100000, { step: 0.1 }),
  { ...flag("wide", "Two columns wide", false), section: "content" },
  { ...flag("confirm", "Second tap to confirm", false), section: "content" },
  action("tap_action", "Tap"),
  action("hold_action", "Hold"),
  action("double_tap_action", "Double tap"),
  list("rules", "Colour rules", ruleOptions, "color", {
    subtitle: "label",
    help: "Colours by value. The last rule that fits wins.",
  }),
];

export class IridiaTiles extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-tiles",
    name: "Iridia Tiles",
    description:
      "Values, switches, scenes and scripts as equal tiles, with colours by value and a padlock.",
    options: [
      ...headOptions,
      list("entities", "Entities", itemOptions, "entity", { required: true, subtitle: "name" }),
      number("columns", "Columns", 1, 8, { help: "Empty: as many as fit." }),
      flag("icons", "Icons", true),
      flag("names", "Names", true),
      flag("values", "Values", true),
      flag("last_changed", "Time of the last change", false),
      flag("color_when_on", "Colour what is on", true),
      flag("vertical", "Icon on top", false),
      flag(
        "lock",
        "Padlock",
        false,
        "Tiles that switch something work only after a tap on the padlock.",
      ),
      ...commonOptions,
      ...tapOptions,
    ],
    stub: (hass) => ({
      entities: pick(
        hass,
        4,
        (e) =>
          ["light", "switch", "sensor", "lock"].includes(domainOf(e.entity_id)) &&
          !isUnavailable(e),
      ),
    }),
    suggest: (_h, id) => ({ entities: [id] }),
    grid: { columns: 6, rows: "auto", min_columns: 3 },
  };

  static properties = {
    ...IridiaCard.properties,
    armed: { state: true },
    open: { state: true },
  };

  private armed?: string;
  private open = false;
  private armTimer?: ReturnType<typeof setTimeout>;
  private lockTimer?: ReturnType<typeof setTimeout>;
  private clock?: ReturnType<typeof setInterval>;
  private list: Item[] = [];

  protected configured(): void {
    this.list = items<Item>(this.config.entities);
  }

  protected watched(): string[] {
    return this.list.map((i) => i.entity);
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.clock = setInterval(() => this.config?.last_changed && this.requestUpdate(), 60_000);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.clock);
    clearTimeout(this.armTimer);
    clearTimeout(this.lockTimer);
    this.armed = undefined;
    this.open = false;
  }

  protected extra(): unknown {
    if (!this.config.lock) return nothing;
    return html`<button
      class="icon"
      aria-pressed=${this.open}
      aria-label=${this.open ? "Lock the tiles" : "Unlock the tiles"}
      @click=${() => {
        this.open = !this.open;
        clearTimeout(this.lockTimer);
        if (this.open) this.lockTimer = setTimeout(() => (this.open = false), 60_000);
      }}
    >
      <ha-icon .icon=${this.open ? "mdi:lock-open-variant" : "mdi:lock"}></ha-icon>
    </button>`;
  }

  protected heading(): string | undefined {
    return this.config.title ?? (this.config.lock ? "Tiles" : undefined);
  }

  private action(i: Item): Tappable {
    const e = i.entity;
    if (canRun(e)) {
      const d = domainOf(e);
      const service = d === "scene" || d === "script" ? `${d}.turn_on` : `${d}.press`;
      return tappable(i, {
        action: "perform-action",
        perform_action: service,
        target: { entity_id: e },
      });
    }
    return tappable(i, canToggle(e) ? { action: "toggle" } : undefined);
  }

  /** Does a tap change something, rather than only open a page or a dialog? */
  private changes = (i: Tappable): boolean =>
    !["more-info", "navigate", "url", "popup", "none", undefined].includes(i.tap_action?.action);

  private tile(i: Item) {
    const c = this.config;
    const e = this.hass?.states[i.entity];
    const item = this.action(i);
    const changes = this.changes(item);
    const locked = c.lock && !this.open && changes;
    const v = readValue(this.hass, i.entity, i);
    const rule = matchRule(i.rules, i.attribute ? e?.attributes[i.attribute] : e?.state);
    const on = isActive(e);
    const base = i.color
      ? this.color(i.color)
      : (lightColor(e) ?? (rule ? this.color(rule.color) : "var(--ir-accent)"));
    const col = rule?.color ? this.color(rule.color) : base;
    const lit = on && c.color_when_on && (canToggle(i.entity) || !!rule);
    const name = i.name ?? (e ? nameOf(this.hass, i.entity) : i.entity);
    const max = i.bar_max ?? 100;
    const armed = this.armed === i.entity;
    const showValue = c.values && !canRun(i.entity);
    const text = rule?.label ?? v.text;
    const big = v.num !== undefined && !isStateful(i.entity);
    const body = html`
      ${
        c.icons
          ? html`<ha-icon
              style=${lit || i.color || rule ? `color:${this.inkOf(col)}` : ""}
              .icon=${locked ? "mdi:lock-outline" : (i.icon ?? iconOf(this.hass, i.entity))}
            ></ha-icon>`
          : nothing
      }
      <span class="txt">
        ${c.names ? html`<span class="name one">${name}</span>` : nothing}
        ${
          armed
            ? html`<b class="one">Tap again</b>`
            : showValue
              ? html`<b
                  class="one num ${big ? "big" : ""}"
                  style=${rule?.color && !lit ? `color:${this.inkOf(col)}` : ""}
                  >${text}${v.unit && !rule?.label ? html`<small> ${v.unit}</small>` : nothing}</b
                >`
              : nothing
        }
        ${
          c.last_changed && e
            ? html`<small class="soft one"
                >${formatRelative(this.hass, Date.parse(e.last_changed))}</small
              >`
            : nothing
        }
      </span>
      ${
        i.bar && v.num !== undefined
          ? html`<i
              class="bar"
              style="--p:${Math.min(1, Math.max(0, v.num / max))};--c:${col}"
            ></i>`
          : nothing
      }
    `;
    const cls = `tile t ${lit ? "lit" : ""} ${c.vertical ? "vert" : ""} ${i.wide ? "wide" : ""} ${armed ? "arm" : ""}`;
    const style = `--c:${col}`;
    if (!e) return html`<div class="${cls} gone" title="Not found">${body}</div>`;
    if (!canTap(item)) return html`<div class=${cls} style=${style}>${body}</div>`;
    return html`<button
      class=${cls}
      style=${style}
      ?disabled=${locked}
      aria-pressed=${canToggle(i.entity) ? on : nothing}
      ${this.press(item)}
    >
      ${body}
    </button>`;
  }

  /** With `confirm`, the first tap only asks for a second one. */
  protected act(item: Tappable & Partial<Item>, g: Gesture): void {
    clearTimeout(this.armTimer);
    if (g === "tap" && item.confirm && this.changes(item) && this.armed !== item.entity) {
      this.armed = item.entity;
      this.armTimer = setTimeout(() => (this.armed = undefined), 4000);
      return;
    }
    this.armed = undefined;
    super.act(item, g);
  }

  private inkOf(col: string): string {
    return this.dark ? col : `color-mix(in srgb, ${col} 60%, #10262e)`;
  }

  protected body(): unknown {
    if (!this.list.length) return this.note("Add an entity to this card.");
    const n = this.config.columns;
    return html`<div
      class="tiles"
      style=${n ? `grid-template-columns:repeat(${n},minmax(0,1fr))` : ""}
    >
      ${this.list.map((i) => this.tile(i))}
    </div>`;
  }

  getCardSize(): number {
    return 1 + Math.ceil(this.list.length / 2);
  }

  static styles = [
    shell,
    css`
      .tiles {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 142px), 1fr));
        gap: 10px;
      }
      .t {
        position: relative;
        display: flex;
        align-items: center;
        gap: 11px;
        min-height: 62px;
        padding: 9px 14px;
        text-align: start;
        color: var(--ir-ink);
        overflow: hidden;
        transition:
          background 0.2s,
          border-color 0.2s;
      }
      .t ha-icon {
        color: var(--ir-soft);
      }
      .txt {
        display: grid;
        flex: 1;
        line-height: 1.25;
      }
      .name {
        font-size: 14px;
      }
      .txt b {
        font-size: 14px;
        font-weight: 500;
        color: var(--ir-soft);
      }
      .txt b.big {
        font-size: 20px;
        font-weight: 600;
        color: var(--ir-ink);
      }
      .txt b.big small {
        font-size: 0.68em;
      }
      .txt:has(b.big) .name {
        color: var(--ir-soft);
      }
      .txt:not(:has(b)) .name {
        font-weight: 600;
        font-size: 15px;
      }
      .lit {
        background: color-mix(in srgb, var(--c) 24%, transparent);
        border-color: color-mix(in srgb, var(--c) 50%, transparent);
      }
      .lit .txt b {
        color: var(--ir-ink);
      }
      .vert {
        flex-direction: column;
        align-items: start;
        gap: 8px;
        padding: 13px 14px;
      }
      .vert .txt {
        width: 100%;
      }
      .wide {
        grid-column: span 2;
      }
      .arm {
        background: var(--ir-warn);
        color: #1d1408;
      }
      .arm :is(b, ha-icon) {
        color: inherit !important;
      }
      .gone {
        opacity: 0.55;
      }
      .bar {
        position: absolute;
        inset: auto 0 0;
        height: 4px;
        background: linear-gradient(
          to right,
          var(--c) calc(var(--p) * 100%),
          var(--ir-track) calc(var(--p) * 100%)
        );
      }
      [aria-pressed="true"].icon {
        color: var(--ir-accent-text);
      }
    `,
  ];
}
