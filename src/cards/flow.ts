import { css, html, nothing, svg, type PropertyValues } from "lit";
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
import {
  area,
  lanes,
  ribbonPath,
  ribbons,
  type Box,
  type End,
  type Ribbon,
  type Source,
} from "../core/ribbons";
import { hasStatistics, loadStates, loadStatistics, type Point } from "../core/series";
import { steps } from "../core/wind";
import { story, wayOf, type Way } from "../house/story";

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
  import_color?: string;
  home_color?: string;
  status: boolean;
  graphs: boolean;
  height?: number;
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
  return n * perUnit(hass!, id!);
}

/** How many watts one unit of this sensor is; its history comes in the same unit. */
export function perUnit(hass: Hass, id: string): number {
  const unit = String(hass.states[id]?.attributes.unit_of_measurement ?? "W").trim();
  return { kW: 1000, MW: 1e6, mW: 0.001 }[unit] ?? 1;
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

/** What the small graph of a tile shows: the last day in steps of ten minutes. */
const DAY = 24 * 3600_000;
const STEP = 600_000;
const RELOAD_MS = 5 * 60_000;
const GAP = 10;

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
      flag("status", "Line that says what goes on", true),
      flag("graphs", "Small graphs", true, "The last 24 hours, behind each value."),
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
      { ...colour("import_color", "Colour while you take from the grid"), section: "look" },
      { ...colour("battery_color", "Battery colour"), section: "look" },
      { ...colour("home_color", "Home colour"), section: "look" },
      number("height", "Least height", 160, 1200, {
        unit: "px",
        section: "look",
        help: "Empty: what the tiles need. The drawing fills whatever room the card has.",
      }),
      ...tapOptions,
    ],
    stub: (hass) => {
      const p = pick(hass, 1, (e) => e.attributes.device_class === "power" && !isUnavailable(e));
      return { title: "Energy now", ...(p[0] ? { grid: p[0] } : {}) };
    },
    grid: { columns: 6, rows: "auto", min_columns: 4 },
  };

  static properties = {
    ...IridiaCard.properties,
    room: { state: true },
    past: { state: true },
  };

  private devices: Extra[] = [];
  /** Size of the drawing on the screen. */
  private room?: { w: number; h: number };
  private past: Partial<Record<End, Point[]>> = {};
  private ro?: ResizeObserver;
  private seen?: Element;
  private loadedFor = "";
  private run = 0;
  private timer?: ReturnType<typeof setInterval>;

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

  connectedCallback(): void {
    super.connectedCallback();
    this.timer = setInterval(() => {
      if (!document.hidden && this.isConnected) void this.load();
    }, RELOAD_MS);
    if (this.loadedFor) void this.load();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.timer);
    this.ro?.disconnect();
    this.ro = this.seen = undefined;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    const stage = this.renderRoot.querySelector(".stage") ?? undefined;
    if (stage !== this.seen) {
      this.ro?.disconnect();
      this.seen = stage;
      if (stage) {
        this.ro = new ResizeObserver(([e]) => {
          const { width: w, height: h } = e.contentRect;
          if (w && h && (Math.abs(w - (this.room?.w ?? 0)) > 0.5 || h !== this.room?.h))
            this.room = { w, h };
        });
        this.ro.observe(stage);
      }
    }
    const c = this.config;
    const key = [c.graphs, ...this.solar, c.grid, c.grid_export, c.battery, c.home].join();
    if (this.hass && key !== this.loadedFor) {
      this.loadedFor = key;
      void this.load();
    }
  }

  /** The last day of every tile, for its small graph. */
  private async load(): Promise<void> {
    const { hass, config: c } = this;
    if (!hass || !c.graphs) {
      this.past = {};
      return;
    }
    const run = ++this.run;
    const end = Date.now();
    const start = Math.floor((end - DAY) / STEP) * STEP;
    const span = { start, end, until: end };
    const read = async (ids: (string | undefined)[], signs: number[]): Promise<Point[]> => {
      const rows = await Promise.all(
        ids.map(async (id) => {
          if (!id || !hass.states[id]) return [];
          const [stats] = hasStatistics(hass, id)
            ? await loadStatistics(hass, [{ entity: id, meter: false }], span, "5minute")
            : [[]];
          const raw = stats.length ? stats : (await loadStates(hass, [{ entity: id }], span))[0];
          const each = perUnit(hass, id);
          return steps(raw, start, end, STEP, "mean", !stats.length).map((v) =>
            v === undefined ? v : v * each,
          );
        }),
      );
      const n = Math.max(0, ...rows.map((r) => r.length));
      return Array.from({ length: n }, (_, i): Point | undefined => {
        const now = rows.map((r) => r[i]);
        return now.every((v) => v === undefined)
          ? undefined
          : [start + i * STEP, now.reduce<number>((t, v, k) => t + (v ?? 0) * signs[k], 0)];
      }).filter((p) => p !== undefined);
    };
    try {
      const [solar, grid, home] = await Promise.all([
        read(
          this.solar,
          this.solar.map(() => 1),
        ),
        read([c.grid, c.grid_export], [c.invert_grid ? -1 : 1, -1]),
        read([c.home], [1]),
      ]);
      if (run === this.run) this.past = { solar, grid, home };
    } catch (err) {
      // The graphs are a background; the numbers do not need them.
      console.warn("[iridia-flow]", err);
    }
  }

  private hue(k: End, taking = false): string {
    const c = this.config;
    if (k === "grid" && taking && c.import_color) return this.color(c.import_color);
    return this.color(c[`${k}_color`], this.color(ENERGY[k]));
  }

  private show(w: number): string {
    return formatPower(this.hass, Math.abs(w)).join(" ");
  }

  /** Left the sources, right the home with its devices. Together they fill the drawing. */
  private place(left: Source[], beside: number): Partial<Record<End, Box>> & { devices: Box[] } {
    const { w, h } = this.room!;
    const side = w < 440 ? w * 0.385 : Math.min(560, Math.max(170, w * 0.31));
    const out: ReturnType<IridiaFlow["place"]> = { devices: [] };
    const tall = (h - GAP * (left.length - 1)) / Math.max(1, left.length);
    left.forEach((k, i) => (out[k] = { x: 0, y: i * (tall + GAP), w: side, h: tall }));
    const small = Math.min(64, h / 4);
    const home = h - beside * (small + GAP);
    out.home = { x: w - side, y: 0, w: side, h: home };
    for (let i = 0; i < beside; i++)
      out.devices.push({ x: w - side, y: home + GAP + i * (small + GAP), w: side, h: small });
    if (!left.length) out.home.x = (w - side) / 2;
    return out;
  }

  private at(b: Box): string {
    return `left:${b.x.toFixed(1)}px;top:${b.y.toFixed(1)}px;width:${b.w.toFixed(1)}px;height:${b.h.toFixed(1)}px`;
  }

  private tile(
    k: End,
    box: Box,
    t: {
      icon: string;
      name: string;
      watts: number;
      id?: string;
      way?: Way;
      note?: unknown;
      level?: number;
      color: string;
      idle: boolean;
    },
  ) {
    const c = this.config;
    const g = c.graphs ? area(this.past[k] ?? [], 200) : undefined;
    const value = t.idle && k !== "home" ? "Idle" : this.show(t.watts);
    const level = t.level === undefined ? undefined : `${formatNumber(this.hass, t.level, 0)}%`;
    return html`<button
      class="node ${k} ${t.idle ? "idle" : ""} ${box.h >= 170 ? "tall" : box.w >= 200 ? "wide" : ""}"
      style="${this.at(box)};--c:${t.color}"
      aria-label=${[`${t.name}: ${value}`, t.way?.word, level].filter(Boolean).join(", ")}
      ${this.press(tappable({ entity: t.id }))}
    >
      ${
        t.level === undefined
          ? nothing
          : html`<i
              class="liquid ${t.idle ? "" : t.watts < 0 ? "up" : "down"}"
              style="height:${Math.min(100, Math.max(0, t.level))}%"
              ><svg viewBox="0 0 200 8" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 4Q12.5 0 25 4T50 4T75 4T100 4T125 4T150 4T175 4T200 4V8H0Z" /></svg
              ><b></b
            ></i>`
      }
      ${
        g?.line
          ? html`<svg
              class="graph"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path class="fill" d=${g.fill} />
              <path class="line" d=${g.line} />
            </svg>`
          : nothing
      }
      <span class="top"
        ><ha-icon .icon=${t.icon}></ha-icon>${
          c.names ? html`<span class="one">${t.name}</span>` : nothing
        }${level ? html`<em class="num">${level}</em>` : nothing}</span
      >
      ${c.values ? html`<b class="value num">${value}</b>` : nothing}
      ${
        t.way
          ? html`<span class="way"
              >${t.way.arrow ? html`<ha-icon .icon=${`mdi:arrow-${t.way.arrow}`}></ha-icon>` : nothing}${t.way.word}</span
            >`
          : nothing
      }
      ${t.note ?? nothing}
    </button>`;
  }

  private ribbon(r: Ribbon, a: number, b: number, i: number, taking: boolean) {
    const from = this.hue(r.from, taking);
    const to = this.hue(r.to);
    const d = ribbonPath(r, a, b);
    const loop = r.to !== "home";
    // More power moves faster, but never so fast that it flickers.
    const pace = Math.max(1.5, 4.2 - Math.log10(Math.max(r.watts, 10)) * 0.75);
    return svg`<linearGradient id="r${i}" gradientUnits="userSpaceOnUse"
        x1=${loop ? 0 : a} x2=${loop ? 0 : b} y1=${loop ? r.y1 : 0} y2=${loop ? r.y2 : 0}>
        <stop offset="0" stop-color=${from} /><stop offset="1" stop-color=${to} />
      </linearGradient>
      <g stroke="url(#r${i})" class="ribbon">
        <path class="halo" d=${d} stroke-width=${r.w + 10} />
        <path class="band" d=${d} stroke-width=${r.w}
          ><title>${`${r.from} to ${r.to}: ${this.show(r.watts)}`}</title></path>
      </g>
      ${lanes(r.w).map((off, k) => {
        // Evenly spread starts, so the lights never line up into a bar.
        const late = ((k * 0.382 + i * 0.23) % 1) * pace;
        return svg`<path class="light" pathLength="100" d=${ribbonPath(r, a, b, off)}
          style="animation-duration:${pace.toFixed(2)}s;animation-delay:-${late.toFixed(2)}s" />
          <path class="light head" pathLength="100" d=${ribbonPath(r, a, b, off)}
          style="animation-duration:${pace.toFixed(2)}s;animation-delay:-${late.toFixed(2)}s" />`;
      })}`;
  }

  /** A line without power: it shows what could flow, and keeps the middle from being empty. */
  private guide(from: Box, home: Box, a: number, b: number, n: number, of: number) {
    const r = {
      y1: from.y + from.h / 2,
      y2: home.y + home.h * (0.5 + ((n + 0.5) / of - 0.5) * 0.5),
      to: "home",
    } as Ribbon;
    return svg`<path class="guide" d=${ribbonPath(r, a, b)} />`;
  }

  private status(p: Power) {
    const c = this.config;
    const s = story(
      { ...p, car: 0 },
      Math.max(c.tolerance, 1),
      (w) => this.show(w),
      !!(c.grid ?? c.grid_export),
    );
    const tone = {
      import: this.hue("grid", true),
      export: this.hue("grid"),
      solar: this.hue("solar"),
      battery: this.hue("battery"),
      car: "",
    }[s.tone ?? "car"];
    return html`<p class="status">
      <b style=${tone ? `color:color-mix(in srgb, ${tone} 85%, var(--ir-ink))` : ""}>${s.lead}</b
      >${s.rest ? `, ${s.rest}` : ""}
    </p>`;
  }

  protected body(): unknown {
    const c = this.config;
    if (!c.solar && !c.grid && !c.battery && !c.home)
      return this.note("Choose a grid, solar, battery or home power sensor.");
    const p = this.power();
    const f = flows(p);
    const least = Math.max(c.tolerance, 0.5);
    const left: Source[] = [
      ...(this.solar.length ? (["solar"] as const) : []),
      ...(c.battery ? (["battery"] as const) : []),
      ...((c.grid ?? c.grid_export) ? (["grid"] as const) : []),
    ];
    // One or two devices stand below the home; more get rows of their own.
    const beside = this.devices.length <= 2 && left.length > 1 ? this.devices : [];
    const need = Math.max(left.length * 92 + (left.length - 1) * GAP, 150 + beside.length * 74);
    return html`${c.status ? this.status(p) : nothing}
      <div class="stage" style="min-height:${c.height ?? need}px">
        ${this.room ? this.drawing(p, f, left, beside, least) : nothing}
      </div>
      ${
        this.devices.length > beside.length
          ? html`<div class="devs">${this.devices.map((d, i) => this.device(d, i, p, least))}</div>`
          : nothing
      }`;
  }

  private drawing(p: Power, f: Flows, left: Source[], beside: Extra[], least: number) {
    const c = this.config;
    const { devices, ...boxes } = this.place(left, beside.length);
    const { w, h } = this.room!;
    const home = boxes.home!;
    const a = left.length ? boxes[left[0]]!.w : 0;
    const all = ribbons(f, boxes, least);
    const state = this.hass?.states[c.battery_level ?? ""];
    const level = isUnavailable(state) ? undefined : toNumber(state!.state);
    const taking = p.grid >= least;
    const rest = left.filter((k) => !all.some((r) => r.from === k && r.to === "home"));
    const parts = [
      ["solar", f.solarHome],
      ["battery", f.batteryHome],
      ["grid", f.gridHome],
    ] as [Source, number][];
    const fed = parts.reduce((t, [, n]) => t + n, 0);
    const own = fed > 0 ? Math.round(((fed - f.gridHome) / fed) * 100) : undefined;
    const tiles = {
      solar: { icon: "mdi:solar-power", name: "Solar", id: this.solar[0], way: undefined },
      battery: {
        icon: p.battery <= -least ? "mdi:battery-charging" : "mdi:battery",
        name: "Battery",
        id: c.battery,
        way: wayOf("battery", p.battery, least),
        level,
      },
      grid: {
        icon: "mdi:transmission-tower",
        name: "Grid",
        id: c.grid ?? c.grid_export,
        way: wayOf("grid", p.grid, least),
      },
    };
    return html`<svg
        class="wires"
        width=${w}
        height=${h}
        viewBox="0 0 ${w} ${h}"
        aria-hidden="true"
      >
        ${rest.map((k) => this.guide(boxes[k]!, home, a, home.x, left.indexOf(k), left.length))}
        ${all.map((r, i) => this.ribbon(r, a, home.x, i, r.from === "grid"))}
      </svg>
      ${left.map((k) =>
        this.tile(k, boxes[k]!, {
          ...tiles[k],
          watts: p[k],
          color: this.hue(k, k === "grid" && taking),
          idle: Math.abs(p[k]) < least,
        }),
      )}
      ${this.tile("home", home, {
        icon: "mdi:home",
        name: "Home",
        watts: p.home,
        id: c.home,
        color: this.hue("home"),
        idle: false,
        note:
          own === undefined || !left.length
            ? undefined
            : html`<span class="mix"
                  >${parts.map(([k, n]) =>
                    n >= least
                      ? html`<i style="flex:${n.toFixed(0)};background:${this.hue(k, true)}"></i>`
                      : nothing,
                  )}</span
                >${
                  left.includes("grid") && left.length > 1
                    ? html`<span class="way">${own}% own power</span>`
                    : nothing
                }`,
      })}
      ${beside.map((d, i) => this.device(d, i, p, least, devices[i]))}`;
  }

  private device(d: Extra, i: number, p: Power, least: number, box?: Box) {
    const w = watts(this.hass, d.entity);
    const col = this.color(d.color, this.color(["pink", "cyan", "orange", "lime"][i % 4]));
    const idle = w === undefined || Math.abs(w) < least;
    return html`<button
      class="tile dev ${idle ? "idle" : ""} ${box ? "beside" : ""} ${box && box.w < 150 ? "tight" : ""}"
      style="${box ? `${this.at(box)};` : ""}--c:${col};--p:${idle ? 0 : Math.min(1, Math.abs(w) / Math.max(p.home, 1))}"
      ${this.press(tappable(d))}
    >
      <ha-icon .icon=${d.icon ?? "mdi:power-plug"}></ha-icon>
      <span class="one">${d.name ?? nameOf(this.hass, d.entity)}</span>
      <b class="num">${w === undefined ? "–" : idle && box ? "Idle" : this.show(w)}</b>
    </button>`;
  }

  getCardSize(): number {
    return 6;
  }

  static styles = [
    shell,
    css`
      .status {
        margin: -8px 0 0;
        color: var(--ir-soft);
      }
      .status b {
        font-weight: 600;
      }
      .stage {
        position: relative;
        flex: 1 0 auto;
      }
      .wires {
        position: absolute;
        inset: 0;
        overflow: visible;
        pointer-events: none;
      }
      .wires path {
        fill: none;
      }
      .band {
        stroke-opacity: 0.42;
      }
      .halo {
        stroke-opacity: 0.09;
      }
      .guide {
        stroke: color-mix(in srgb, var(--ir-ink) 13%, transparent);
        stroke-width: 1.5;
        stroke-dasharray: 2 7;
        stroke-linecap: round;
      }
      .light {
        stroke: #fff;
        stroke-width: 2.2;
        stroke-linecap: round;
        stroke-opacity: 0.3;
        stroke-dasharray: 15 35;
        animation: move 3s linear infinite;
      }
      .light.head {
        stroke-opacity: 0.9;
        stroke-dasharray: 4 46;
        animation-name: lead;
      }
      :host([light]) .light {
        stroke-opacity: 0.6;
      }
      :host([light]) .light.head {
        stroke-opacity: 1;
      }
      :host([still]) .light {
        display: none;
      }
      @keyframes move {
        from {
          stroke-dashoffset: 50;
        }
        to {
          stroke-dashoffset: 0;
        }
      }
      @keyframes lead {
        from {
          stroke-dashoffset: 39;
        }
        to {
          stroke-dashoffset: -11;
        }
      }
      .node {
        position: absolute;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 2px;
        padding: 8px 16px;
        border-radius: var(--ir-inner);
        border: 1px solid color-mix(in srgb, var(--c) 55%, transparent);
        background: linear-gradient(
          120deg,
          color-mix(in srgb, var(--c) 20%, transparent),
          color-mix(in srgb, var(--c) 9%, transparent)
        );
        container-type: inline-size;
        transition:
          border-color 0.4s,
          background 0.4s;
      }
      .node > * {
        position: relative;
      }
      .node.idle {
        border-color: color-mix(in srgb, var(--c) 26%, transparent);
        background: color-mix(in srgb, var(--c) 6%, transparent);
      }
      .top {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 14.5px;
        color: var(--ir-soft);
      }
      .top ha-icon {
        color: var(--c);
      }
      .top em {
        margin-inline-start: auto;
        font-style: normal;
        font-weight: 600;
        color: var(--ir-ink);
      }
      .value {
        font-size: clamp(20px, 13cqw, 32px);
        font-weight: 650;
        line-height: 1.15;
        white-space: nowrap;
      }
      .home .value {
        font-size: clamp(22px, 16cqw, 42px);
      }
      .idle .value {
        color: var(--ir-soft);
        font-weight: 600;
      }
      .way {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: 14px;
        white-space: nowrap;
      }
      .way ha-icon {
        --mdc-icon-size: 16px;
        color: var(--c);
      }
      .mix {
        display: flex;
        gap: 3px;
        height: 7px;
        margin: 8px 0 5px;
      }
      .mix i {
        border-radius: 4px;
        min-width: 5px;
      }
      .node .graph {
        position: absolute;
        inset: auto 0 0;
        width: 100%;
        height: 40%;
        opacity: 0.55;
      }
      /* Where there is room, the graph stands clear of the words. */
      .wide .graph {
        inset: 14% 0 0 auto;
        width: 50%;
        height: 86%;
        opacity: 0.9;
      }
      .node.tall {
        justify-content: flex-start;
        padding-top: 16px;
      }
      .tall .graph {
        height: calc(100% - 138px);
        opacity: 1;
      }
      .graph .fill {
        fill: color-mix(in srgb, var(--c) 17%, transparent);
      }
      .graph .line {
        fill: none;
        stroke: color-mix(in srgb, var(--c) 60%, transparent);
        stroke-width: 1.4;
        vector-effect: non-scaling-stroke;
      }
      .node .liquid {
        position: absolute;
        inset: auto 0 0;
        background: linear-gradient(
          color-mix(in srgb, var(--c) 30%, transparent),
          color-mix(in srgb, var(--c) 14%, transparent)
        );
        transition: height 1s;
      }
      .liquid svg {
        position: absolute;
        left: 0;
        bottom: 100%;
        width: 200%;
        height: 7px;
        fill: color-mix(in srgb, var(--c) 30%, transparent);
      }
      .up svg,
      .down svg {
        animation: wave 7s linear infinite;
      }
      @keyframes wave {
        to {
          transform: translateX(-50%);
        }
      }
      .liquid b {
        position: absolute;
        inset: 0;
        overflow: hidden;
      }
      .up b::before,
      .down b::before {
        content: "";
        position: absolute;
        inset: 0;
        background: linear-gradient(
          transparent 20%,
          color-mix(in srgb, var(--c) 34%, transparent) 50%,
          transparent 80%
        );
        animation: rise 3.6s ease-in-out infinite;
      }
      .down b::before {
        animation-direction: reverse;
      }
      @keyframes rise {
        from {
          transform: translateY(100%);
        }
        to {
          transform: translateY(-100%);
        }
      }
      @container (max-width: 150px) {
        .top {
          font-size: 13px;
          gap: 5px;
        }
        .top ha-icon {
          --mdc-icon-size: 17px;
        }
        .way {
          font-size: 12.5px;
          gap: 2px;
        }
        .way ha-icon {
          --mdc-icon-size: 14px;
        }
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
      .dev.beside {
        position: absolute;
        min-height: 0;
        border-radius: var(--ir-inner);
        border-color: color-mix(in srgb, var(--c) 50%, transparent);
      }
      .dev.tight {
        padding: 0 9px;
        gap: 5px;
        font-size: 13px;
      }
      .tight ha-icon {
        --mdc-icon-size: 18px;
      }
      .dev.beside.idle {
        border-color: color-mix(in srgb, var(--c) 22%, transparent);
        background: color-mix(in srgb, var(--c) 6%, transparent);
      }
      .dev.beside:not(.idle) {
        background: color-mix(in srgb, var(--c) 14%, transparent);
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
        .light {
          display: none;
        }
        .liquid svg,
        .liquid b::before {
          animation: none;
        }
      }
    `,
  ];
}
