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
import { ENERGY } from "../core/colors";
import { formatNumber, formatPower, toNumber } from "../core/format";
import { isUnavailable, nameOf, pick, type Hass } from "../core/ha";
import { shell } from "../core/looks";
import {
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

interface Extra extends Tappable {
  entity: string;
  name?: string;
  icon?: string;
  color?: string;
}

interface Config extends BaseConfig {
  solar?: string | string[];
  grid?: string;
  grid_export?: string;
  battery?: string;
  battery_level?: string;
  home?: string;
  devices?: (Extra | string)[];
  invert_grid: boolean;
  invert_battery: boolean;
  names: boolean;
  values: boolean;
  tolerance: number;
  solar_color?: string;
  grid_color?: string;
  battery_color?: string;
  home_color?: string;
}

const extraOptions: Options = [
  entity("entity", "Power", ["sensor"], { required: true }),
  text("name", "Name"),
  icon(),
  colour(),
];

/** Power in watts, whatever unit the sensor uses. */
export function watts(hass: Hass | undefined, id?: string): number | undefined {
  const e = id ? hass?.states[id] : undefined;
  const n = isUnavailable(e) ? undefined : toNumber(e!.state);
  if (n === undefined) return undefined;
  const unit = String(e!.attributes.unit_of_measurement ?? "W").trim();
  return n * ({ kW: 1000, MW: 1e6, mW: 0.001 }[unit] ?? 1);
}

export interface Power {
  solar: number;
  /** Positive: from the grid. Negative: to the grid. */
  grid: number;
  /** Positive: the battery gives. Negative: it charges. */
  battery: number;
  home: number;
}

export interface Flows {
  solarHome: number;
  solarBattery: number;
  solarGrid: number;
  gridHome: number;
  gridBattery: number;
  batteryHome: number;
  batteryGrid: number;
}

/** Who feeds whom: solar first goes to the home, then the battery, then the grid. */
export function flows(p: Power): Flows {
  const charge = Math.max(0, -p.battery);
  const give = Math.max(0, p.battery);
  const out = Math.max(0, -p.grid);
  const take = Math.max(0, p.grid);
  let solar = Math.max(0, p.solar);
  let need = Math.max(0, p.home);
  const use = (n: number) => {
    const v = Math.min(solar, n);
    solar -= v;
    return v;
  };
  const solarHome = use(need);
  need -= solarHome;
  const solarBattery = use(charge);
  const solarGrid = Math.min(solar, out);
  const batteryHome = Math.min(give, need);
  need -= batteryHome;
  const gridBattery = Math.min(take, charge - solarBattery);
  return {
    solarHome,
    solarBattery,
    solarGrid,
    batteryHome,
    batteryGrid: Math.min(give - batteryHome, out - solarGrid),
    gridBattery,
    gridHome: Math.min(take - gridBattery, need),
  };
}

type Key = "solar" | "grid" | "battery" | "home";
const AT: Record<Key, [number, number]> = {
  solar: [200, 52],
  grid: [56, 168],
  home: [344, 168],
  battery: [200, 284],
};
const R = 42;
/** Height of the drawing, which is 400 wide. */
const H = 350;

export class IridiaFlow extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-flow",
    name: "Iridia Energy Flow",
    description:
      "Where the power comes from and goes to right now: solar, grid, battery, home and devices.",
    options: [
      ...headOptions,
      {
        ...entity("solar", "Solar power", ["sensor"]),
        selector: {
          entity: { multiple: true, filter: [{ domain: ["sensor"], device_class: "power" }] },
        },
      },
      entity("grid", "Grid power", ["sensor"], {
        help: "Above zero when you take from the grid.",
      }),
      entity("grid_export", "Power to the grid", ["sensor"], {
        help: "Only if your meter has two sensors.",
      }),
      entity("battery", "Battery power", ["sensor"], {
        help: "Above zero when the battery gives power.",
      }),
      entity("battery_level", "Battery level", ["sensor"]),
      entity("home", "Home power", ["sensor"], { help: "Empty: worked out from the others." }),
      list("devices", "Devices", extraOptions, "entity", { subtitle: "name" }),
      flag("names", "Names", true),
      flag("values", "Values", true),
      flag(
        "invert_grid",
        "Turn grid around",
        false,
        "When your sensor is below zero while you take power.",
      ),
      flag(
        "invert_battery",
        "Turn battery around",
        false,
        "When your sensor is above zero while it charges.",
      ),
      ...commonOptions,
      number("tolerance", "Hide below", 0, 1000, { unit: "W", default: 15, section: "look" }),
      { ...colour("solar_color", "Solar colour"), section: "look" },
      { ...colour("grid_color", "Grid colour"), section: "look" },
      { ...colour("battery_color", "Battery colour"), section: "look" },
      { ...colour("home_color", "Home colour"), section: "look" },
      ...tapOptions,
    ],
    stub: (hass) => {
      const p = pick(hass, 1, (e) => e.attributes.device_class === "power" && !isUnavailable(e));
      return { title: "Energy now", ...(p[0] ? { grid: p[0] } : {}) };
    },
    grid: { columns: 6, rows: "auto", min_columns: 4 },
  };

  private devices: Extra[] = [];

  protected configured(): void {
    this.devices = items<Extra>(this.config.devices);
  }

  private get solar(): string[] {
    const s = this.config.solar;
    return s ? (Array.isArray(s) ? s : [s]) : [];
  }

  protected watched(): (string | undefined)[] {
    const c = this.config;
    return [
      ...this.solar,
      c.grid,
      c.grid_export,
      c.battery,
      c.battery_level,
      c.home,
      ...this.devices.map((d) => d.entity),
    ];
  }

  protected defaultIcon(): string {
    return "mdi:transmission-tower";
  }

  private power(): Power {
    const c = this.config;
    const h = this.hass;
    const solar = this.solar.reduce((t, id) => t + (watts(h, id) ?? 0), 0);
    const grid =
      (watts(h, c.grid) ?? 0) * (c.invert_grid ? -1 : 1) - Math.abs(watts(h, c.grid_export) ?? 0);
    const battery = (watts(h, c.battery) ?? 0) * (c.invert_battery ? -1 : 1);
    return { solar, grid, battery, home: watts(h, c.home) ?? Math.max(0, solar + grid + battery) };
  }

  private hue(k: Key): string {
    return this.color(this.config[`${k}_color`], this.color(ENERGY[k]));
  }

  private show(w: number): string {
    return formatPower(this.hass, Math.abs(w)).join(" ");
  }

  private line(from: Key, to: Key, w: number, most: number, d: string) {
    if (w < this.config.tolerance) return nothing;
    const speed = Math.max(0.7, 3 - 2.3 * Math.sqrt(w / Math.max(most, 1)));
    return svg`<path class="wire" d=${d} stroke=${this.hue(from)}
      ><title>${`${from} to ${to}: ${this.show(w)}`}</title></path>
      ${this.config.animate ? svg`<path class="dash" d=${d} stroke=${this.hue(from)} style="animation-duration:${speed.toFixed(2)}s" />` : nothing}`;
  }

  private node(
    k: Key,
    icon: string,
    name: string,
    value: string,
    id?: string,
    note?: string,
    level?: number,
  ) {
    const [x, y] = AT[k];
    const c = this.config;
    const col = this.hue(k);
    const len = 2 * Math.PI * R;
    return html`<button
        class="node"
        style="left:${(x / 400) * 100}%;top:${(y / H) * 100}%;--c:${col}"
        aria-label=${`${name}: ${value}${note ? `, ${note}` : ""}`}
        ${this.press(tappable({ entity: id }))}
      >
        <svg viewBox="0 0 92 92" aria-hidden="true">
          <circle class="disc" cx="46" cy="46" r=${R} />
          <circle
            class="edge"
            cx="46"
            cy="46"
            r=${R}
            stroke-dasharray=${level === undefined ? "none" : `${(len * level) / 100} ${len}`}
            transform="rotate(-90 46 46)"
          />
        </svg>
        <ha-icon .icon=${icon}></ha-icon>
        ${c.values ? html`<b class="num">${value}</b>` : nothing}
        ${note ? html`<small>${note}</small>` : nothing}
      </button>
      ${
        c.names
          ? html`<span
              class="cap soft ${k}"
              style=${
                k === "solar"
                  ? `left:${((x + 52) / 400) * 100}%;top:${(y / H) * 100}%`
                  : `left:${(x / 400) * 100}%;top:${((y + 45) / H) * 100}%`
              }
              >${name}</span
            >`
          : nothing
      }`;
  }

  protected body(): unknown {
    const c = this.config;
    if (!c.solar && !c.grid && !c.battery && !c.home)
      return this.note("Choose a grid, solar, battery or home power sensor.");
    const p = this.power();
    const f = flows(p);
    const most = Math.max(...Object.values(f), 1);
    const has = {
      solar: this.solar.length > 0,
      battery: !!c.battery,
      grid: !!(c.grid ?? c.grid_export),
    };
    const levelNow = isUnavailable(this.hass?.states[c.battery_level ?? ""])
      ? undefined
      : toNumber(this.hass?.states[c.battery_level!]?.state);
    const crop =
      `${has.solar ? 0 : 100} ${H - (has.solar ? 0 : 100) - (has.battery ? 0 : 100)}`.split(" ");
    const gridNote =
      p.grid < -c.tolerance ? "selling" : p.grid > c.tolerance ? "buying" : undefined;
    const label = (w: number) => this.show(w);
    return html`<div class="crop" style="--top:${crop[0]};--h:${crop[1]}">
        <div class="map">
          <svg class="wires" viewBox="0 0 400 ${H}" aria-hidden="true">
            ${has.solar ? this.line("solar", "home", f.solarHome, most, "M212 94Q212 156 302 156") : nothing}
            ${has.solar && has.grid ? this.line("solar", "grid", f.solarGrid, most, "M188 94Q188 156 98 156") : nothing}
            ${has.solar && has.battery ? this.line("solar", "battery", f.solarBattery, most, "M200 94V242") : nothing}
            ${has.grid ? this.line("grid", "home", f.gridHome, most, "M98 168H302") : nothing}
            ${has.battery ? this.line("battery", "home", f.batteryHome, most, "M212 242Q212 180 302 180") : nothing}
            ${has.battery && has.grid ? this.line("battery", "grid", f.batteryGrid, most, "M188 242Q188 180 98 180") : nothing}
            ${has.battery && has.grid ? this.line("grid", "battery", f.gridBattery, most, "M98 180Q188 180 188 242") : nothing}
          </svg>
          ${has.solar ? this.node("solar", "mdi:solar-power", "Solar", label(p.solar), this.solar[0]) : nothing}
          ${has.grid ? this.node("grid", "mdi:transmission-tower", "Grid", label(p.grid), c.grid ?? c.grid_export, gridNote) : nothing}
          ${
            has.battery
              ? this.node(
                  "battery",
                  p.battery < -c.tolerance ? "mdi:battery-charging" : "mdi:battery",
                  "Battery",
                  label(p.battery),
                  c.battery,
                  levelNow === undefined ? undefined : `${formatNumber(this.hass, levelNow, 0)}%`,
                  levelNow,
                )
              : nothing
          }
          ${this.node("home", "mdi:home", "Home", label(p.home), c.home)}
        </div>
      </div>
      ${
        this.devices.length
          ? html`<div class="devs">
              ${this.devices.map((d, i) => {
                const w = watts(this.hass, d.entity);
                const col = this.color(
                  d.color,
                  this.color(["pink", "cyan", "orange", "lime"][i % 4]),
                );
                return html`<button
                  class="tile dev ${w !== undefined && w >= c.tolerance ? "" : "idle"}"
                  style="--c:${col};--p:${Math.min(1, (w ?? 0) / Math.max(p.home, 1))}"
                  ${this.press(tappable(d))}
                >
                  <ha-icon .icon=${d.icon ?? "mdi:power-plug"}></ha-icon>
                  <span class="one">${d.name ?? nameOf(this.hass, d.entity)}</span>
                  <b class="num">${w === undefined ? "–" : this.show(w)}</b>
                </button>`;
              })}
            </div>`
          : nothing
      }`;
  }

  getCardSize(): number {
    return 6;
  }

  static styles = [
    shell,
    css`
      .crop {
        /* 400 wide, or larger when the card has to fill more height. */
        --wide: max(400px, (var(--ir-stretch) - 170px) * 400 / var(--h));
        --k: calc(min(100cqw - 2 * var(--ir-pad), var(--wide)) / 400);
        position: relative;
        width: calc(var(--k) * 400);
        margin: auto;
        height: calc(var(--h) * var(--k));
        overflow: hidden;
      }
      .map {
        position: absolute;
        inset: calc(var(--top) * var(--k) * -1) 0 auto;
        aspect-ratio: 400 / 350;
      }
      .wires {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }
      .wire {
        fill: none;
        stroke-width: 2.5;
        opacity: 0.42;
      }
      .dash {
        fill: none;
        stroke-width: 5.5;
        stroke-linecap: round;
        stroke-dasharray: 0.1 22;
        animation: move 2s linear infinite;
      }
      @keyframes move {
        to {
          stroke-dashoffset: -44.2;
        }
      }
      .node {
        position: absolute;
        translate: -50% -50%;
        width: 23%;
        aspect-ratio: 1;
        display: grid;
        place-content: center;
        justify-items: center;
        text-align: center;
        line-height: 1.15;
        border-radius: 50%;
      }
      .node svg {
        position: absolute;
        inset: 0;
      }
      .disc {
        fill: color-mix(in srgb, var(--c) 14%, transparent);
        stroke: color-mix(in srgb, var(--c) 28%, transparent);
        stroke-width: 4;
      }
      .edge {
        fill: none;
        stroke: var(--c);
        stroke-width: 4;
        stroke-linecap: round;
      }
      .node ha-icon {
        color: var(--c);
        --mdc-icon-size: max(21px, 21 * var(--k));
      }
      .node b {
        font-size: max(12px, 14.5 * var(--k));
        font-weight: 600;
        white-space: nowrap;
      }
      .node small {
        font-size: max(12px, 11.5 * var(--k));
        color: var(--ir-soft);
      }
      .cap {
        position: absolute;
        translate: -50% 0;
        font-size: max(13px, 12 * var(--k));
      }
      .cap.solar {
        translate: 0 -50%;
      }
      .devs {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 8px;
      }
      .dev {
        position: relative;
        overflow: hidden;
        display: flex;
        align-items: center;
        gap: 9px;
        min-height: 46px;
        padding: 0 13px;
        font-size: 14px;
      }
      .dev::before {
        content: "";
        position: absolute;
        inset: 0;
        width: calc(var(--p) * 100%);
        background: color-mix(in srgb, var(--c) 28%, transparent);
      }
      .dev > * {
        position: relative;
      }
      .dev ha-icon {
        color: var(--c);
      }
      .dev b {
        margin-inline-start: auto;
        font-weight: 600;
        white-space: nowrap;
      }
      .idle ha-icon {
        color: var(--ir-soft);
      }
      @media (prefers-reduced-motion: reduce) {
        .dash {
          animation: none;
          stroke-dasharray: none;
          opacity: 0;
        }
      }
    `,
  ];
}
