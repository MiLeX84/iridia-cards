import { css, html, nothing, svg } from "lit";
import { tappable, type Tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { SERIES } from "../core/colors";
import { judged, readValue, toNumber } from "../core/format";
import { nameOf, pick } from "../core/ha";
import { shell } from "../core/looks";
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
import { arc } from "../elements/dial";
import { matchRule, ruleOptions, type Rule } from "../core/tone";

interface Item extends Tappable {
  entity: string;
  name?: string;
  icon?: string;
  color?: string;
  attribute?: string;
  unit?: string;
  decimals?: number;
  min?: number;
  max?: number;
  max_entity?: string;
  rules?: Rule[];
}

interface Config extends BaseConfig {
  entities: (Item | string)[];
  shape: "rings" | "gauges" | "bars";
  names: boolean;
  values: boolean;
  track: boolean;
  glow: boolean;
  size?: number;
}

const itemOptions: Options = [
  entity("entity", "Entity", undefined, { required: true }),
  text("name", "Name"),
  icon(),
  colour(),
  number("min", "Empty at", -100000, 100000, { step: 0.1 }),
  number("max", "Full at", -100000, 100000, { step: 0.1, help: "Empty: 100." }),
  entity("max_entity", "Or: full at the value of", ["sensor", "input_number", "number"]),
  text("attribute", "Attribute"),
  text("unit", "Unit", { help: "MWh, Wh, MW and W are converted to the kWh or kW chosen here." }),
  number("decimals", "Decimals", 0, 5),
  list("rules", "Colour rules", ruleOptions, "color", { subtitle: "label" }),
  action("tap_action", "Tap"),
];

export class IridiaRings extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-rings",
    name: "Iridia Rings",
    description: "Values against a target, as rings, gauges or bars.",
    options: [
      ...headOptions,
      list("entities", "Entities", itemOptions, "entity", { required: true, subtitle: "name" }),
      choice(
        "shape",
        "Shape",
        [
          ["rings", "Rings in one another"],
          ["gauges", "Gauges side by side"],
          ["bars", "Bars"],
        ],
        "rings",
      ),
      flag("names", "Names", true),
      flag("values", "Values", true),
      flag("track", "Track", true, "The empty part of the ring."),
      flag("glow", "Glow", false),
      ...commonOptions,
      number("size", "Ring size", 60, 400, { unit: "px", section: "look" }),
      ...tapOptions,
    ],
    stub: (hass) => ({
      entities: pick(
        hass,
        3,
        (e) => e.attributes.unit_of_measurement === "%" && toNumber(e.state) !== undefined,
      ),
    }),
    suggest: (hass, id) =>
      hass.states[id]?.attributes.unit_of_measurement === "%"
        ? { entities: [id], shape: "gauges" }
        : null,
    grid: { columns: 6, rows: "auto", min_columns: 3 },
  };

  private list: Item[] = [];

  protected configured(): void {
    this.list = items<Item>(this.config.entities);
  }

  protected watched(): (string | undefined)[] {
    return this.list.flatMap((i) => [i.entity, i.max_entity]);
  }

  private read(i: Item, n: number) {
    const v = readValue(this.hass, i.entity, i);
    const e = this.hass?.states[i.entity];
    const rule = matchRule(i.rules, judged(v, i.attribute ? e?.attributes[i.attribute] : e?.state));
    const min = i.min ?? 0;
    const target = i.max_entity ? readValue(this.hass, i.max_entity, { unit: i.unit }) : undefined;
    const max = target?.num ?? i.max ?? 100;
    const part = v.num === undefined || max === min ? 0 : (v.num - min) / (max - min);
    return {
      i,
      icon: rule?.icon ?? i.icon,
      name: i.name ?? nameOf(this.hass, i.entity),
      text: rule?.label ?? v.text,
      unit: rule?.label ? "" : v.unit,
      part: Math.min(1, Math.max(0, part)),
      color: this.color(rule?.color ?? i.color ?? SERIES[n % SERIES.length]),
    };
  }

  protected body(): unknown {
    if (!this.list.length) return this.note("Add an entity to this card.");
    const all = this.list.map((i, n) => this.read(i, n));
    const { shape } = this.config;
    return shape === "gauges"
      ? this.gauges(all)
      : shape === "bars"
        ? this.bars(all)
        : this.rings(all);
  }

  private value(r: ReturnType<IridiaRings["read"]>) {
    return this.config.values
      ? html`<b class="num">${r.text}${r.unit ? html`<small> ${r.unit}</small>` : nothing}</b>`
      : nothing;
  }

  private rings(all: ReturnType<IridiaRings["read"]>[]) {
    const c = this.config;
    const w = Math.min(13, 52 / all.length);
    const gap = Math.min(5, w * 0.38);
    return html`<div class="rings">
      <svg
        viewBox="0 0 148 148"
        role="img"
        style="width:${c.size ?? 148}px"
        aria-label=${all.map((r) => `${r.name} ${Math.round(r.part * 100)}%`).join(", ")}
      >
        ${all.map((r, k) => {
          const rad = 74 - w / 2 - 2 - k * (w + gap);
          const len = 2 * Math.PI * rad;
          return svg`${c.track ? svg`<circle class="track" cx="74" cy="74" r=${rad} stroke-width=${w} />` : nothing}
            <circle class="fill ${c.glow ? "glow" : ""}" cx="74" cy="74" r=${rad} stroke=${r.color} style="color:${r.color}"
              stroke-width=${r.part ? w : 0} stroke-dasharray="${(len * r.part).toFixed(2)} ${len.toFixed(2)}" transform="rotate(-90 74 74)" />`;
        })}
      </svg>
      ${
        c.names || c.values
          ? html`<div class="key">
              ${all.map(
                (r) =>
                  html`<button style="--c:${r.color}" ${this.press(tappable(r.i))}>
                    <i></i>${c.names ? html`<span class="one">${r.name}</span>` : nothing}
                    ${this.value(r)}
                  </button>`,
              )}
            </div>`
          : nothing
      }
    </div>`;
  }

  private gauges(all: ReturnType<IridiaRings["read"]>[]) {
    const c = this.config;
    return html`<div class="gauges" style="--w:${c.size ?? 118}px">
      ${all.map(
        (r) =>
          html`<button class="gauge" ${this.press(tappable(r.i))}>
            <svg viewBox="16 16 228 210" aria-hidden="true">
              ${c.track ? svg`<path class="track" d=${arc(135, 405)} stroke-width="20" />` : nothing}
              ${r.part ? svg`<path class="fill ${c.glow ? "glow" : ""}" d=${arc(135, 135 + 270 * r.part)} stroke=${r.color} style="color:${r.color}" stroke-width="20" />` : nothing}
            </svg>
            <span class="mid">
              ${r.icon ? html`<ha-icon style="color:${r.color}" .icon=${r.icon}></ha-icon>` : nothing}
              ${this.value(r)}
            </span>
            ${c.names ? html`<span class="soft one">${r.name}</span>` : nothing}
          </button>`,
      )}
    </div>`;
  }

  private bars(all: ReturnType<IridiaRings["read"]>[]) {
    const c = this.config;
    return html`<div class="bars">
      ${all.map(
        (r) =>
          html`<button style="--c:${r.color};--p:${r.part}" ${this.press(tappable(r.i))}>
            <span class="line">
              ${c.names ? html`<span class="one">${r.name}</span>` : nothing} ${this.value(r)}
            </span>
            <i class=${c.track ? "" : "bare"}></i>
          </button>`,
      )}
    </div>`;
  }

  static styles = [
    shell,
    css`
      circle,
      path {
        fill: none;
        stroke-linecap: round;
        transition: stroke-dasharray 0.4s;
      }
      .track {
        stroke: var(--ir-track);
      }
      .glow {
        filter: drop-shadow(0 0 5px currentColor);
      }
      b {
        font-weight: 600;
        white-space: nowrap;
      }
      small {
        color: var(--ir-soft);
        font-weight: 500;
      }
      .rings {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 12px 20px;
      }
      .rings svg {
        flex: none;
        max-width: 100%;
        overflow: visible;
      }
      .key {
        flex: 1 1 130px;
        display: grid;
      }
      .key button {
        display: flex;
        align-items: center;
        gap: 9px;
        min-height: 36px;
      }
      .key i {
        flex: none;
        width: 11px;
        height: 11px;
        border-radius: 50%;
        background: var(--c);
      }
      .key b {
        margin-inline-start: auto;
      }
      .gauges {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 96px), 1fr));
        gap: 12px;
      }
      .gauge {
        position: relative;
        display: grid;
        justify-items: center;
        text-align: center;
        border-radius: 16px;
      }
      .gauge svg {
        width: min(100%, var(--w));
      }
      .gauge .mid {
        position: absolute;
        inset: 0 0 26px;
        display: grid;
        place-content: center;
        justify-items: center;
      }
      .gauge b {
        font-size: 20px;
      }
      .gauge small {
        font-size: 13px;
      }
      .gauge > .one {
        max-width: 100%;
      }
      .bars,
      .bars button {
        grid-template-columns: minmax(0, 1fr);
      }
      .bars {
        display: grid;
        gap: 14px;
      }
      .bars button {
        display: grid;
        gap: 7px;
      }
      .line {
        display: flex;
        gap: 10px;
      }
      .line b {
        flex: none;
        margin-inline-start: auto;
      }
      .bars i {
        height: 12px;
        border-radius: 6px;
        background: linear-gradient(var(--c), var(--c)) no-repeat 0 0 / calc(var(--p) * 100%) 100%
          var(--ir-track);
      }
      .bars i.bare {
        background-color: transparent;
      }
    `,
  ];
}
