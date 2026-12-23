import { css, html, nothing, svg } from "lit";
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
import { formatRelative, judged, readValue } from "../core/format";
import { loadStates, spanOf, sparkline, thin, type Point } from "../core/series";
import { entitiesOf, showValue, templatesOf, valueOptions, type ValueItem } from "../core/value";
import { domainOf, isUnavailable, nameOf, pick } from "../core/ha";
import { atMost, shell } from "../core/looks";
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
import {
  canRun,
  canToggle,
  iconOf,
  isActive,
  isStateful,
  matchRule,
  whenOptions,
  type Rule,
} from "../core/tone";

interface Item extends Tappable, ValueItem {
  name?: string;
  icon?: string;
  color?: string;
  bar?: boolean;
  bar_min?: number;
  bar_max?: number;
  bar_target?: string;
  graph?: boolean;
  switch?: boolean;
  wide?: boolean;
  confirm?: boolean;
  show_when?: (Rule & { entity?: string })[];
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
  controls: boolean;
  layout: "tiles" | "rows";
  lock: boolean;
  lock_entity?: string;
}

const itemOptions: Options = [
  entity("entity", "Entity"),
  text("name", "Name"),
  icon(),
  colour(),
  {
    ...flag("switch", "Switch at the side", false, "A tap on the rest opens the details."),
    section: "content",
  },
  { ...flag("graph", "Small graph of the last 24 hours", false), section: "content" },
  { ...flag("bar", "Bar under the value", false), section: "content" },
  number("bar_min", "Bar is empty at", -100000, 100000, { step: 0.1 }),
  number("bar_max", "Bar is full at", -100000, 100000, { step: 0.1 }),
  entity("bar_target", "Mark on the bar"),
  { ...flag("wide", "Two columns wide", false), section: "content" },
  { ...flag("confirm", "Second tap to confirm", false), section: "content" },
  action("tap_action", "Tap"),
  action("hold_action", "Hold"),
  action("double_tap_action", "Double tap"),
  ...valueOptions,
  list(
    "show_when",
    "Show only when",
    [entity("entity", "Entity", undefined, { help: "Empty: the tile's own." }), ...whenOptions],
    "entity",
    { subtitle: "state", help: "The tile shows when all of these are true." },
  ),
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
      choice(
        "layout",
        "Layout",
        [
          ["tiles", "Tiles"],
          ["rows", "Rows: name left, value right"],
        ],
        "tiles",
      ),
      number("columns", "Columns", 1, 8, {
        help: "At most this many; fewer on a narrow screen. Empty: as many as fit.",
      }),
      entity("lock_entity", "Padlock uses this helper", ["input_boolean", "switch"], {
        help: "The tiles are unlocked for everyone while it is on.",
      }),
      flag("icons", "Icons", true),
      flag("names", "Names", true),
      flag("values", "Values", true),
      flag("last_changed", "Time of the last change", false),
      flag("color_when_on", "Colour what is on", true),
      flag("vertical", "Icon on top", false),
      flag("controls", "Sliders and lists", true, "To change a number or a choice on the tile."),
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
    lines: { state: true },
    drag: { state: true },
  };

  private lines: Record<string, Point[]> = {};
  private loaded?: string;
  /** The number under the finger, before it is sent. */
  private drag?: { id: string; value: number };
  private armed?: Item;
  private open = false;
  private armTimer?: ReturnType<typeof setTimeout>;
  private lockTimer?: ReturnType<typeof setTimeout>;
  private clock?: ReturnType<typeof setInterval>;
  private list: Item[] = [];

  protected configured(): void {
    this.list = items<Item>(this.config.entities);
  }

  protected watched(): (string | undefined)[] {
    return [
      this.config.lock_entity,
      ...this.list.flatMap((i) => [
        ...entitiesOf(i),
        i.bar_target,
        ...(i.show_when ?? []).map((w) => w.entity),
      ]),
    ];
  }

  protected templates(): string[] {
    return this.list.flatMap(templatesOf);
  }

  protected updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    void this.loadLines();
  }

  /** One call for the small graphs of all tiles, again every five minutes. */
  private async loadLines(): Promise<void> {
    const ids = this.list.flatMap((i) => (i.graph && i.entity ? [i.entity] : []));
    if (!ids.length || !this.hass) return;
    const key = `${ids.join()}@${Math.floor(Date.now() / 300_000)}`;
    if (this.loaded === key) return;
    this.loaded = key;
    try {
      const all = await loadStates(
        this.hass,
        ids.map((entity) => ({ entity })),
        spanOf("24h"),
      );
      this.lines = Object.fromEntries(ids.map((id, n) => [id, thin(all[n], 60)]));
    } catch (err) {
      console.warn("Iridia: the small graphs could not be loaded:", err);
    }
  }

  private shows(i: Item): boolean {
    return (i.show_when ?? []).every((w) => {
      const id = w.entity ?? i.entity;
      const raw = id ? this.hass?.states[id]?.state : undefined;
      return !!matchRule([w], judged(readValue(this.hass, id), raw));
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.clock = setInterval(() => {
      if (!document.hidden) this.requestUpdate();
    }, 60_000);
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
    const helper = this.config.lock_entity;
    if (!this.config.lock && !helper) return nothing;
    const open = this.unlocked();
    return html`<button
      class="icon"
      aria-pressed=${open}
      aria-label=${open ? "Lock the tiles" : "Unlock the tiles"}
      @click=${() => {
        if (helper) {
          void this.hass?.callService?.("homeassistant", "toggle", {}, { entity_id: helper });
          return;
        }
        this.open = !this.open;
        clearTimeout(this.lockTimer);
        if (this.open) this.lockTimer = setTimeout(() => (this.open = false), 60_000);
      }}
    >
      <ha-icon .icon=${open ? "mdi:lock-open-variant" : "mdi:lock"}></ha-icon>
    </button>`;
  }

  private unlocked(): boolean {
    const { lock, lock_entity } = this.config;
    if (lock_entity) return this.hass?.states[lock_entity]?.state === "on";
    return !lock || this.open;
  }

  protected heading(): string | undefined {
    const { title, lock, lock_entity } = this.config;
    return title ?? (lock || lock_entity ? "Tiles" : undefined);
  }

  private action(i: Item): Tappable {
    const e = i.entity;
    if (!e || i.switch) return tappable(i);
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

  /** A switch, slider or list on the tile itself. */
  private control(i: Item, locked: boolean, name: string): "side" | "below" | undefined {
    const e = i.entity ? this.hass?.states[i.entity] : undefined;
    if (!e || !i.entity || isUnavailable(e)) return undefined;
    if (i.switch && canToggle(i.entity)) return "side";
    if (!this.config.controls || locked || i.attribute || i.template || name === "")
      return undefined;
    return ["number", "input_number", "select", "input_select"].includes(domainOf(i.entity))
      ? "below"
      : undefined;
  }

  private call(service: string, id: string, data: Record<string, unknown> = {}): void {
    const domain = service === "toggle" ? "homeassistant" : domainOf(id);
    void this.hass?.callService?.(domain, service, data, { entity_id: id });
  }

  private sideSwitch(i: Item, on: boolean, locked: boolean, name: string) {
    return html`<button
      class="sw ${on ? "on" : ""}"
      role="switch"
      aria-checked=${on}
      aria-label=${name}
      ?disabled=${locked}
      @click=${() => {
        if (i.confirm && this.armed !== i) return this.arm(i);
        this.armed = undefined;
        this.call("toggle", i.entity!);
      }}
    ></button>`;
  }

  private changer(i: Item, name: string) {
    const id = i.entity!;
    const e = this.hass!.states[id];
    const a = e.attributes;
    if (domainOf(id).endsWith("select"))
      return html`<select
        aria-label=${name}
        @change=${(ev: Event) =>
          this.call("select_option", id, { option: (ev.target as HTMLSelectElement).value })}
      >
        ${((a.options as string[] | undefined) ?? []).map(
          (o) =>
            html`<option .value=${o} ?selected=${o === e.state}>
              ${this.hass?.formatEntityState?.(e, o) ?? o}
            </option>`,
        )}
      </select>`;
    const value = this.drag?.id === id ? this.drag.value : Number(e.state);
    const min = Number(a.min ?? 0);
    const max = Number(a.max ?? 100);
    const read = (ev: Event) => Number((ev.target as HTMLInputElement).value);
    return html`<input
      type="range"
      aria-label=${name}
      min=${min}
      max=${max}
      step=${Number(a.step ?? 1)}
      style="--p:${(value - min) / (max - min || 1)}"
      .value=${String(value)}
      @input=${(ev: Event) => (this.drag = { id, value: read(ev) })}
      @change=${(ev: Event) => {
        this.call("set_value", id, { value: read(ev) });
        // The new state arrives a moment later; until then keep what was chosen.
        setTimeout(() => (this.drag = undefined), 1000);
      }}
    />`;
  }

  private bar(i: Item, num: number | undefined, col: string) {
    if (!i.bar || num === undefined) return nothing;
    const min = i.bar_min ?? 0;
    const max = i.bar_max ?? 100;
    const part = (v: number) => Math.min(1, Math.max(0, (v - min) / (max - min || 1)));
    const target = i.bar_target
      ? readValue(this.hass, i.bar_target, { unit: i.unit }).num
      : undefined;
    return html`<i class="bar" style="--p:${part(num)};--c:${col}"
      >${target === undefined ? nothing : html`<i style="--p:${part(target)}"></i>`}</i
    >`;
  }

  private line(i: Item, col: string) {
    const d = i.graph && i.entity ? sparkline(this.lines[i.entity] ?? [], 100, 30) : "";
    if (!d) return nothing;
    return html`<svg
      class="line"
      style="--c:${col}"
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      ${svg`<path class="area" d="${d}L100 30L0 30Z" /><path d=${d} />`}
    </svg>`;
  }

  private tile(i: Item) {
    const c = this.config;
    const id = i.entity ?? "";
    const e = this.hass?.states[id];
    const item = { ...this.action(i), source: i };
    const changes = this.changes(item);
    const shut = !this.unlocked();
    const v = showValue(this.hass, i, this.rendered);
    const { rule } = v;
    const on = isActive(e);
    const col = v.color ? this.color(v.color) : (lightColor(e) ?? "var(--ir-accent)");
    const lit = on && c.color_when_on && (canToggle(id) || !!rule);
    const name = i.name ?? (e ? nameOf(this.hass, id) : id);
    const armed = this.armed === i;
    const control = this.control(i, shut, name);
    const locked = shut && (changes || control === "side");
    const showValueLine = c.values && !!(id || i.template) && !canRun(id) && !i.switch;
    const dragged = this.drag?.id === id ? this.drag.value : undefined;
    const words =
      dragged !== undefined
        ? readValue({ ...this.hass!, states: { [id]: { ...e!, state: String(dragged) } } }, id, i)
            .text
        : (rule?.label ?? v.text);
    const big = v.num !== undefined && !isStateful(id);
    const body = html`
      ${this.line(i, col)}
      ${
        c.icons && (v.icon || id)
          ? html`<ha-icon
              style=${
                (lit || v.color ? `color:${this.inkOf(col)};` : "") +
                (v.turn !== undefined && !locked ? `rotate:${v.turn}deg` : "")
              }
              .icon=${locked ? "mdi:lock-outline" : (v.icon ?? iconOf(this.hass, id))}
            ></ha-icon>`
          : nothing
      }
      <span class="txt">
        <span class="words">
          ${c.names ? html`<span class="name one">${name}</span>` : nothing}
          ${
            armed
              ? html`<b class="one">Tap again</b>`
              : showValueLine
                ? html`<b
                    class="one num ${big ? "big" : ""} ${v.old ? "old" : ""}"
                    style=${rule?.color && !lit ? `color:${this.inkOf(col)}` : ""}
                    >${words}${
                      v.unit && !rule?.label ? html`<small> ${v.unit}</small>` : nothing
                    }</b
                  >`
                : nothing
          }
        </span>
        ${
          v.note
            ? html`<small
                class="soft second"
                style=${v.noteColor ? `color:${this.inkOf(this.color(v.noteColor))}` : ""}
                >${v.note}</small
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
      ${control === "side" ? this.sideSwitch(i, on, locked, name) : nothing}
      ${control === "below" ? this.changer(i, name) : nothing} ${this.bar(i, v.num, col)}
    `;
    const cls = `tile t ${lit ? "lit" : ""} ${c.vertical ? "vert" : ""} ${i.wide ? "wide" : ""} ${armed ? "arm" : ""} ${control ?? ""}`;
    const style = `--c:${col}`;
    if (id && !e) return html`<div class="${cls} gone" title="Not found">${body}</div>`;
    if (!canTap(item)) return html`<div class=${cls} style=${style}>${body}</div>`;
    // A button cannot hold another control, so here it lies under the rest.
    if (control)
      return html`<div class=${cls} style=${style}>
        <button class="under" aria-label=${name} ${this.press(item)}></button>${body}
      </div>`;
    return html`<button
      class=${cls}
      style=${style}
      ?disabled=${locked}
      aria-pressed=${canToggle(id) && !i.switch ? on : nothing}
      ${this.press(item)}
    >
      ${body}
    </button>`;
  }

  private arm(i: Item): void {
    clearTimeout(this.armTimer);
    this.armed = i;
    this.armTimer = setTimeout(() => (this.armed = undefined), 4000);
  }

  /** With `confirm`, the first tap only asks for a second one. */
  protected act(item: Tappable & { source?: Item }, g: Gesture): void {
    const i = item.source;
    if (g === "tap" && i?.confirm && this.changes(item) && this.armed !== i) return this.arm(i);
    this.armed = undefined;
    super.act(item, g);
  }

  private inkOf(col: string): string {
    return this.dark ? col : `color-mix(in srgb, ${col} 60%, #10262e)`;
  }

  protected body(): unknown {
    if (!this.list.length) return this.note("Add an entity to this card.");
    const n = this.config.columns;
    return html`<div class="tiles ${this.config.layout}" style=${atMost(n, 110)}>
      ${this.list.filter((i) => this.shows(i)).map((i) => this.tile(i))}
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
        flex: 1;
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
      .bar i {
        position: absolute;
        inset: -4px auto 0 calc(var(--p) * 100% - 1px);
        width: 3px;
        background: var(--ir-ink);
      }
      .words {
        display: grid;
      }
      .second {
        overflow-wrap: anywhere;
      }
      .old {
        opacity: 0.6;
      }
      .t > :is(ha-icon, .txt, .sw, input) {
        position: relative;
      }
      .t:has(.line) {
        padding-bottom: 40px;
      }
      .line {
        position: absolute;
        inset: auto 0 0;
        width: 100%;
        height: 34px;
        pointer-events: none;
        opacity: 0.8;
      }
      .line path {
        fill: none;
        stroke: var(--c);
        stroke-width: 1.5px;
        vector-effect: non-scaling-stroke;
      }
      .line .area {
        fill: var(--c);
        fill-opacity: 0.2;
        stroke: none;
      }
      :is(.side, .below) > :is(ha-icon, .txt) {
        pointer-events: none;
      }
      .t > .under {
        position: absolute;
        inset: 0;
        border-radius: inherit;
      }
      .sw {
        flex: none;
        width: 50px;
        height: 30px;
        border-radius: 15px;
        background: var(--ir-track);
        border: 1px solid color-mix(in srgb, var(--ir-ink) 30%, transparent);
        transition: background 0.2s;
      }
      .sw::before {
        /* a finger needs more room than the switch itself */
        content: "";
        position: absolute;
        inset: -9px;
      }
      .sw::after {
        content: "";
        display: block;
        width: 22px;
        height: 22px;
        margin: 3px;
        border-radius: 50%;
        background: var(--ir-ink);
        transition: translate 0.2s;
      }
      .sw.on {
        background: var(--c);
      }
      .sw.on::after {
        translate: 20px 0;
        background: #fff;
      }
      .sw:disabled {
        opacity: 0.5;
      }
      .below {
        flex-wrap: wrap;
        row-gap: 4px;
      }
      .below:has(select) {
        padding-inline-end: 38px;
      }
      .t > select {
        /* the whole tile opens the list */
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        opacity: 0;
        font-size: 16px;
        cursor: pointer;
      }
      option {
        color: #14162a;
        background: #fff;
      }
      .below:has(select)::after {
        content: "";
        position: absolute;
        inset-inline-end: 18px;
        top: calc(50% - 7px);
        width: 8px;
        height: 8px;
        border: solid var(--ir-soft);
        border-width: 0 2px 2px 0;
        rotate: 45deg;
        pointer-events: none;
      }
      .below:has(select:focus-visible) {
        outline: 2px solid var(--ir-ink);
      }
      input {
        flex: 1 0 100%;
        height: 32px;
        margin: 0;
        appearance: none;
        background: none;
        cursor: pointer;
        touch-action: pan-y;
      }
      input::-webkit-slider-runnable-track {
        height: 8px;
        border-radius: 4px;
        background: linear-gradient(
          to right,
          var(--c) calc(var(--p) * 100%),
          var(--ir-track) calc(var(--p) * 100%)
        );
      }
      input::-webkit-slider-thumb {
        appearance: none;
        width: 24px;
        height: 24px;
        margin-top: -8px;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 1px 4px rgb(0 0 0 / 0.4);
      }
      input::-moz-range-track {
        height: 8px;
        border-radius: 4px;
        background: var(--ir-track);
      }
      input::-moz-range-progress {
        height: 8px;
        border-radius: 4px;
        background: var(--c);
      }
      input::-moz-range-thumb {
        width: 24px;
        height: 24px;
        border: 0;
        border-radius: 50%;
        background: #fff;
      }
      @container (max-width: 420px) {
        .tiles:not(.rows) .side:not(.wide) > ha-icon {
          display: none;
        }
      }
      .rows {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
      }
      .rows .t {
        width: 100%;
        min-height: 48px;
        padding: 6px 2px;
        border-width: 0 0 1px;
        border-color: var(--ir-track);
        border-radius: 0;
        background: none;
      }
      .rows .t:last-child {
        border-bottom: 0;
      }
      .rows .wide {
        grid-column: auto;
      }
      .rows .words {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
      }
      .rows b,
      .rows b.big {
        flex: none;
        max-width: 60%;
        font-size: 15px;
        font-weight: 600;
        color: var(--ir-ink);
      }
      .rows .lit ha-icon {
        color: var(--c);
      }
      .rows .below:has(select) {
        padding-inline-end: 26px;
      }
      .rows .below:has(select)::after {
        inset-inline-end: 6px;
      }
      [aria-pressed="true"].icon {
        color: var(--ir-accent-text);
      }
    `,
  ];
}
