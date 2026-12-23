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
import { computed } from "../core/colors";
import { formatNumber, formatPower, readValue, toNumber, withUnit } from "../core/format";
import { isUnavailable, pick, type HassEntity } from "../core/ha";
import { shell } from "../core/looks";
import {
  choice,
  colour,
  entity,
  flag,
  list,
  number,
  type Option,
  type Options,
} from "../core/options";
import { iconOf, isActive } from "../core/tone";
import {
  buildHouse,
  carIsHere,
  skyOf,
  type House,
  type HouseConfig,
  type View,
} from "../house/model";
import type { Colors, HouseScene, Live, Spot, Spots } from "../house/scene";
import { watts } from "./flow";

interface Config extends BaseConfig, HouseConfig {
  solar?: string | string[];
  grid?: string;
  grid_export?: string;
  battery?: string;
  battery_level?: string;
  home?: string;
  car?: string;
  car_here?: string;
  car_status?: string;
  heat_pump?: string;
  weather?: string;
  temperature?: string;
  sun: string;
  invert_grid: boolean;
  invert_battery: boolean;
  labels: boolean;
  drag: boolean;
  show_car: boolean;
  falling: boolean;
  tolerance: number;
  view: View;
  height?: number;
  wall_color?: string;
  roof_color?: string;
  bay_color?: string;
  door_color?: string;
  car_color?: string;
  car_top_color?: string;
  charger_color?: string;
}

const wall = (more: Partial<Option> = {}) =>
  choice("wall", "Wall", ["front", "back", "left", "right"], "front", {
    help: "Left and right as seen from the front.",
    ...more,
  });
const metres = (name: string, label: string, max: number, more: Partial<Option> = {}) =>
  number(name, label, 0, max, { step: 0.01, unit: "m", ...more });
const AT = "From the left end of the wall to the middle, seen from outside.";

const openingOptions: Options = [
  choice(
    "kind",
    "Kind",
    ["window", "door", "glass_door", ["bay", "Bay (a part that stands out)"]],
    "window",
  ),
  wall(),
  metres("at", "Place", 40, { help: AT }),
  metres("width", "Width", 40),
  metres("height", "Height", 12),
  metres("sill", "Height above the ground", 12),
  number("panes", "Panes next to each other", 1, 8),
  metres("out", "How far a bay stands out", 3),
  {
    ...entity("light", "Lights"),
    help: "The window glows when one of these is on. Empty: it glows at night.",
    selector: {
      entity: {
        multiple: true,
        filter: [{ domain: ["light", "switch", "group", "binary_sensor"] }],
      },
    },
  },
];

const panelOptions: Options = [
  choice("side", "Side of the roof", ["front", "back"], "front"),
  number("count", "Panels in the row", 1, 60),
  { ...flag("lying", "Lying", false, "Wider than high."), section: undefined },
];

const thingOptions: Options = [
  choice("kind", "Kind", ["battery", "heat_pump", "charger", "gateway", "car"], "battery"),
  wall({ default: undefined }),
  number("at", "Place", -15, 55, { step: 0.01, unit: "m", help: AT }),
  metres("away", "Distance from the wall", 25, {
    help: "For the car. For the gateway and the charger: height above the ground.",
  }),
];

const paint = (name: string, label: string): Option => ({
  ...colour(name, label),
  section: "look",
});

type Module = typeof import("../house/scene");
let engine: Promise<Module> | undefined;

/** The 3D part is a file next to this one and loads when the first house shows. */
function loadEngine(): Promise<Module> {
  const here = import.meta.url;
  const version = typeof __CARD_VERSION__ === "undefined" ? "dev" : __CARD_VERSION__;
  const url = new URL(`./iridia-house.js?v=${version}`, here).href;
  engine ??= (import(/* @vite-ignore */ url) as Promise<Module>).catch((err: unknown) => {
    engine = undefined;
    throw err;
  });
  return engine;
}

/** Whether a heat pump or other machine is running, from its power or its state. */
export function isRunning(e: HassEntity | undefined, power: number | undefined): boolean {
  if (!e || isUnavailable(e)) return false;
  if (toNumber(e.state) !== undefined) return (power ?? 0) > 40;
  const does = e.attributes.hvac_action as string | undefined;
  return !["off", "idle", "standby"].includes(does ?? e.state);
}

interface Label {
  spot: Spot;
  icon: string;
  name: string;
  value: string;
  note?: string;
  color: string;
  entity?: string;
  active: boolean;
}

/** From this width on the values float in the picture instead of below it. */
const WIDE = 760;

export class IridiaHouse extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-house",
    name: "Iridia House",
    description:
      "Your house in 3D, built from a few measurements, with the power that flows through it right now.",
    options: [
      ...headOptions,
      {
        ...entity("solar", "Solar power", ["sensor"]),
        selector: {
          entity: { multiple: true, filter: [{ domain: ["sensor"], device_class: "power" }] },
        },
      },
      entity("grid", "Grid power", ["sensor"], { help: "Above zero when you take from the grid." }),
      entity("grid_export", "Power to the grid", ["sensor"], {
        help: "Only if your meter has two sensors.",
      }),
      entity("battery", "Battery power", ["sensor"], {
        help: "Above zero when the battery gives power.",
      }),
      entity("battery_level", "Battery level", ["sensor"]),
      entity("home", "Home power", ["sensor"], { help: "Empty: worked out from the others." }),
      entity("car", "Car charging power", ["sensor"]),
      entity("car_here", "Car is there", undefined, {
        help: "A plug, a tracker or a status. Empty: the car is always there.",
      }),
      entity("car_status", "Car status", undefined, { help: "Text below the car's power." }),
      entity("heat_pump", "Heat pump", undefined, {
        help: "Its power or its climate. The fan turns while it runs.",
      }),
      entity("weather", "Weather", ["weather"]),
      entity("temperature", "Outdoor temperature", ["sensor"]),
      entity("sun", "Sun", ["sun"], { default: "sun.sun", help: "For day and night." }),
      metres("length", "Length along the ridge", 40, { default: 11 }),
      metres("depth", "Depth", 25, { default: 7.5 }),
      metres("wall_height", "Height of the walls", 12, { default: 2.6 }),
      number("roof_pitch", "Slope of the roof", 5, 65, { unit: "°", default: 38 }),
      choice(
        "view",
        "Seen from",
        [
          ["front_right", "Front, right side"],
          ["front_left", "Front, left side"],
          ["back_right", "Back, right side"],
          ["back_left", "Back, left side"],
        ],
        "front_right",
      ),
      list("openings", "Windows and doors", openingOptions, "kind", {
        subtitle: "wall",
        help: "Empty: some that suit the size.",
      }),
      list("panels", "Rows of solar panels", panelOptions, "count", {
        subtitle: "side",
        help: "From the gutter up. Empty: two rows, when there is a solar sensor.",
      }),
      list("equipment", "Things around the house", thingOptions, "kind", {
        subtitle: "wall",
        help: "Without an entry, a thing shows when there is a sensor for it.",
      }),
      flag("show_car", "Car", true, "Off: only the charger, when there is a sensor for the car."),
      flag("labels", "Values", true),
      flag("falling", "Rain and snow", true, "When the weather entity says so."),
      flag("drag", "Turn by dragging", true),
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
      number("height", "Height of the picture", 160, 1200, {
        unit: "px",
        section: "look",
        help: "Empty: fits the width.",
      }),
      number("tolerance", "No flow below", 0, 1000, { unit: "W", default: 15, section: "look" }),
      paint("wall_color", "Walls"),
      paint("roof_color", "Roof"),
      paint("bay_color", "Bay"),
      paint("door_color", "Front door"),
      paint("car_color", "Car"),
      paint("car_top_color", "Roof and bonnet of the car"),
      paint("charger_color", "Charger"),
      ...tapOptions,
    ],
    stub: (hass) => {
      const p = pick(hass, 1, (e) => e.attributes.device_class === "power" && !isUnavailable(e));
      return { title: "Right now", ...(p[0] ? { grid: p[0] } : {}) };
    },
    grid: { columns: "full", rows: "auto", min_columns: 6 },
  };

  private house?: House;
  private scene?: HouseScene;
  /** The colours and config that the scene was made with. */
  private look = "";
  private stale = true;
  private spots: Spots = {};
  private wide = false;
  private problem?: string;
  private sizes?: ResizeObserver;
  private sight?: IntersectionObserver;
  private inView = false;
  private late?: ReturnType<typeof setTimeout>;
  private rest?: ReturnType<typeof setTimeout>;
  private grip?: { x: number; y: number };

  protected configured(): void {
    const c = this.config;
    this.house = buildHouse(
      c,
      {
        solar: this.solar.length > 0,
        grid: !!(c.grid ?? c.grid_export),
        battery: !!(c.battery ?? c.battery_level),
        car: !!(c.car ?? c.car_here),
        showCar: c.show_car,
        heatPump: !!c.heat_pump,
      },
      c.view,
    );
    this.stale = true;
  }

  private get solar(): string[] {
    return [this.config.solar ?? []].flat();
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
      c.car,
      c.car_here,
      c.car_status,
      c.heat_pump,
      c.weather,
      c.temperature,
      c.sun,
      ...(this.house?.openings ?? []).flatMap((o) => o.light),
    ];
  }

  protected defaultIcon(): string {
    return "mdi:home-lightning-bolt";
  }

  // ── The 3D part ──────────────────────────────────────────────────────────

  connectedCallback(): void {
    super.connectedCallback();
    clearTimeout(this.late);
    document.addEventListener("visibilitychange", this.play);
    this.stale = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("visibilitychange", this.play);
    this.sizes?.disconnect();
    this.sight?.disconnect();
    this.sizes = this.sight = undefined;
    this.scene?.stop();
    clearTimeout(this.rest);
    // The page may only move the card. If it stays away, free the graphics memory.
    this.late = setTimeout(() => this.drop(), 1500);
  }

  private drop(): void {
    this.scene?.dispose();
    this.scene = undefined;
    this.renderRoot.querySelector("canvas")?.remove();
  }

  private play = (): void => {
    if (this.inView && !document.hidden) this.scene?.start();
    else this.scene?.stop();
  };

  /** Colours as rgb, since the scene cannot read CSS variables. */
  private colors(): Colors {
    const c = this.config;
    const rgb = (value: string): string => {
      const m = computed(this, value).match(/[\d.]+/g);
      const plain = computed(this, value);
      return plain.startsWith("rgb") && m
        ? `rgb(${m
            .slice(0, 3)
            .map(Math.round as never)
            .join(",")})`
        : plain;
    };
    // The scene is a dusk, so on a light page it takes a dark tint of the accent.
    const tint = this.dark ? "var(--ir-tint)" : "color-mix(in srgb, var(--ir-accent) 16%, #150c24)";
    const mix = (a: string, share: number, b: string) => `color-mix(in srgb, ${a} ${share}%, ${b})`;
    return {
      tint: rgb(tint),
      accent: rgb("var(--ir-accent)"),
      edge: rgb("var(--ir-edge)"),
      lights: rgb("var(--ir-lights)"),
      solar: rgb(this.color("solar")),
      grid: rgb(this.color("export")),
      battery: rgb(this.color("battery")),
      home: rgb(this.color("home")),
      car: rgb(this.color("car")),
      wall: rgb(this.color(c.wall_color, mix(tint, 10, "#ece6ff"))),
      roof: rgb(this.color(c.roof_color, mix(tint, 60, "#5a4a7c"))),
      bay: rgb(this.color(c.bay_color, mix(tint, 38, "#b9b0d4"))),
      door: rgb(this.color(c.door_color, mix(tint, 35, "#08050f"))),
      paint: rgb(this.color(c.car_color, "var(--ir-accent)")),
      charger: rgb(this.color(c.charger_color, mix(tint, 8, "#ffffff"))),
      carTop: rgb(this.color(c.car_top_color, mix(tint, 35, "#0b0814"))),
    };
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    const old = changed.get("hass") as typeof this.hass;
    if (changed.has("dark") || (old && old.themes !== this.hass?.themes)) this.stale = true;
    void this.refresh();
    this.link();
  }

  private building = false;

  private async refresh(): Promise<void> {
    const stage = this.renderRoot.querySelector<HTMLElement>(".stage");
    if (!stage || !this.isConnected || this.building || !this.house) return;
    this.watch(stage);
    if (this.stale || (!this.scene && !this.problem)) {
      this.stale = false;
      const colors = this.colors();
      const look = JSON.stringify([colors, this.written]);
      if (look !== this.look || !this.scene) {
        this.building = true;
        try {
          const { HouseScene } = await loadEngine();
          this.drop();
          // A canvas can hold only one scene in its life.
          const canvas = document.createElement("canvas");
          stage.prepend(canvas);
          this.scene = new HouseScene(canvas, {
            house: this.house,
            view: this.config.view,
            colors,
            animate: this.config.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches,
            onSpots: (spots) => {
              this.spots = spots;
              this.link();
            },
          });
          canvas.addEventListener("webglcontextlost", () => {
            if (this.scene && canvas.isConnected) {
              this.scene = undefined;
              canvas.remove();
              this.late = setTimeout(() => this.requestUpdate(), 1000);
            }
          });
          this.look = look;
          this.problem = undefined;
          this.scene.update(this.now());
          this.fit(stage);
          this.play();
        } catch (err) {
          console.warn("Iridia: the house cannot be drawn:", err);
          const missing = String(err).includes("import");
          const text = missing
            ? "The file iridia-house.js is missing next to iridia-cards.js."
            : "This device cannot show 3D.";
          if (this.problem !== text) {
            this.problem = text;
            this.requestUpdate();
          }
        } finally {
          this.building = false;
        }
        return;
      }
    }
    this.scene?.update(this.now());
  }

  private watch(stage: HTMLElement): void {
    if (this.sizes) return;
    this.sizes = new ResizeObserver(() => this.fit(stage));
    this.sizes.observe(stage);
    this.sight = new IntersectionObserver((list) => {
      this.inView = list[list.length - 1].isIntersecting;
      this.play();
    });
    this.sight.observe(stage);
  }

  private fit(stage: HTMLElement): void {
    const { clientWidth: w, clientHeight: h } = stage;
    this.scene?.resize(w, h, window.devicePixelRatio || 1);
    if (w > 0 && w >= WIDE !== this.wide) {
      this.wide = w >= WIDE;
      this.requestUpdate();
    }
  }

  // ── Values ───────────────────────────────────────────────────────────────

  private power() {
    const c = this.config;
    const h = this.hass;
    const solar = this.solar.reduce((t, id) => t + (watts(h, id) ?? 0), 0);
    const grid =
      (watts(h, c.grid) ?? 0) * (c.invert_grid ? -1 : 1) - Math.abs(watts(h, c.grid_export) ?? 0);
    const battery = (watts(h, c.battery) ?? 0) * (c.invert_battery ? -1 : 1);
    const car = Math.max(0, watts(h, c.car) ?? 0);
    const home = watts(h, c.home) ?? Math.max(0, solar + grid + battery - car);
    return { solar, grid, battery, home, car };
  }

  private get level(): number | undefined {
    const e = this.hass?.states[this.config.battery_level ?? ""];
    return isUnavailable(e) ? undefined : toNumber(e!.state);
  }

  private carHere(): boolean {
    const c = this.config;
    return carIsHere(c.car_here ? this.hass?.states[c.car_here]?.state : undefined);
  }

  private now(): Live {
    const c = this.config;
    const s = this.hass?.states ?? {};
    const night = s[c.sun]?.state === "below_horizon";
    const sky = skyOf(s[c.weather ?? ""]?.state);
    const p = this.power();
    return {
      ...p,
      least: Math.max(1, c.tolerance),
      level: this.level,
      carHere: this.carHere() || p.car >= Math.max(50, c.tolerance),
      plugged: carIsHere(s[c.car_status ?? c.car_here ?? ""]?.state ?? "off"),
      heatPump: isRunning(s[c.heat_pump ?? ""], watts(this.hass, c.heat_pump)),
      night,
      sky: c.falling || sky === "clear" ? sky : "cloudy",
      lamps: this.house!.openings.map((o) => {
        const lights = [o.light ?? []].flat();
        if (!lights.length) return night ? 0.8 : 0;
        const on = lights.map((id) => s[id]).filter(isActive);
        // Even a dimmed lamp shows from outside.
        const bright = on.map((e) => toNumber(e.attributes.brightness) ?? 255);
        return on.length ? 0.5 + (0.5 * Math.max(...bright)) / 255 : 0;
      }),
    };
  }

  private labels(): Label[] {
    const c = this.config;
    const p = this.power();
    const least = c.tolerance;
    const show = (w: number) => formatPower(this.hass, Math.abs(w), 1).join(" ");
    const out: Label[] = [];
    const add = (l: Label) => out.push(l);
    if (this.solar.length)
      add({
        spot: "solar",
        icon: "mdi:solar-power",
        name: "Solar",
        value: show(p.solar),
        color: this.color("solar"),
        entity: this.solar[0],
        active: p.solar >= least,
      });
    if (c.battery ?? c.battery_level) {
      const level = this.level;
      const does = p.battery >= least ? "Discharging" : p.battery <= -least ? "Charging" : "Idle";
      add({
        spot: "battery",
        icon: does === "Charging" ? "mdi:battery-charging" : "mdi:battery",
        name: "Battery",
        value: show(p.battery),
        note: [level === undefined ? "" : `${formatNumber(this.hass, level, 0)}%`, does]
          .filter(Boolean)
          .join(" · "),
        color: this.color("battery"),
        entity: c.battery ?? c.battery_level,
        active: does !== "Idle",
      });
    }
    if (c.grid ?? c.grid_export)
      add({
        spot: "grid",
        icon: "mdi:transmission-tower",
        name: "Grid",
        value: show(p.grid),
        note: p.grid >= least ? "Importing" : p.grid <= -least ? "Exporting" : "Idle",
        color: this.color("export"),
        entity: c.grid ?? c.grid_export,
        active: Math.abs(p.grid) >= least,
      });
    if (c.home || out.length)
      add({
        spot: "home",
        icon: "mdi:home-lightning-bolt",
        name: "Home",
        value: show(p.home),
        color: this.color("home"),
        entity: c.home,
        active: p.home >= least,
      });
    if (c.car ?? c.car_here) {
      const status = c.car_status ? withUnit(readValue(this.hass, c.car_status)) : undefined;
      add({
        spot: "car",
        icon: "mdi:car-electric",
        name: "Car",
        value: show(p.car),
        note: status ?? (p.car >= least ? "Charging" : this.carHere() ? "There" : "Away"),
        color: this.color("car"),
        entity: c.car ?? c.car_here,
        active: p.car >= least,
      });
    }
    return out;
  }

  // ── Turning ──────────────────────────────────────────────────────────────

  private down = (e: PointerEvent): void => {
    if (!this.config.drag || !this.scene || e.button) return;
    this.grip = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    clearTimeout(this.rest);
  };

  private move = (e: PointerEvent): void => {
    if (!this.grip) return;
    // On a touch screen up and down scrolls the page.
    const dy = e.pointerType === "touch" ? 0 : e.clientY - this.grip.y;
    this.scene?.drag((this.grip.x - e.clientX) * 0.007, dy * 0.004);
    this.grip = { x: e.clientX, y: e.clientY };
  };

  private up = (): void => {
    if (!this.grip) return;
    this.grip = undefined;
    this.rest = setTimeout(() => this.scene?.reset(), 15000);
  };

  // ── Drawing ──────────────────────────────────────────────────────────────

  private label(l: Label, short = false) {
    return html`<button
      class="pill-box ${l.spot} ${l.active ? "" : "idle"}"
      data-spot=${l.spot}
      style="--c:${l.color}"
      aria-label=${`${l.name}: ${l.value}${l.note ? `, ${l.note}` : ""}`}
      ${this.press(tappable({ entity: l.entity } as Tappable))}
    >
      <ha-icon .icon=${l.icon}></ha-icon>
      <span class="txt">
        <small class="one">${l.name}${short && l.note ? ` · ${l.note}` : ""}</small>
        <b class="num">${l.value}</b>
        ${l.note && !short ? html`<small class="one">${l.note}</small>` : nothing}
      </span>
    </button>`;
  }

  /**
   * Draws the thin lines from the values to their things. The values keep their places while
   * the house turns, and the lines only show in the first view.
   */
  private link(): void {
    const stage = this.renderRoot.querySelector<HTMLElement>(".stage");
    const box = stage?.getBoundingClientRect();
    if (!box?.width) return;
    const find = (spot: string) =>
      this.renderRoot.querySelector<HTMLElement>(`.around [data-spot=${spot}]`);
    for (const line of this.renderRoot.querySelectorAll<SVGPathElement>(".links path")) {
      const spot = line.dataset.spot as Spot;
      const at = this.spots[spot];
      const pill = find(spot)?.getBoundingClientRect();
      const show = !!at?.seen && !!pill;
      line.classList.toggle("off", !show);
      if (!at || !pill) continue;
      const left = pill.left - box.left;
      const right = left + pill.width;
      const y = pill.top - box.top;
      if (spot === "grid") {
        // From the side of the value, level and then up or down
        const from = at.x < left ? left : right;
        const mid = y + pill.height / 2;
        const x = (from + at.x) / 2;
        line.setAttribute("d", `M${from} ${mid}C${x} ${mid} ${x} ${at.y} ${at.x} ${at.y}`);
      } else if (y < box.height / 2) {
        const x = Math.max(left + 18, Math.min(right - 18, at.x));
        // Only straight down: a slanted line would cross the house.
        if (Math.abs(at.x - x) > 90) line.classList.add("off");
        line.setAttribute("d", `M${x} ${y + pill.height}L${x} ${at.y}`);
      } else if (at.x > left + 14 && at.x < right - 14)
        line.setAttribute("d", `M${at.x} ${y}L${at.x} ${at.y}`);
      else {
        // Out of the side of the value and up to the thing, with one bend
        const from = at.x < left ? left : right;
        const mid = y + pill.height / 2;
        line.setAttribute("d", `M${from} ${mid}Q${at.x} ${mid} ${at.x} ${at.y}`);
      }
    }
  }

  /** The weather outside, at the end of the title bar. */
  protected extra(): unknown {
    const c = this.config;
    if (!c.weather && !c.temperature) return nothing;
    const id = c.temperature ?? c.weather!;
    const v = readValue(
      this.hass,
      id,
      c.temperature ? { decimals: 1 } : { attribute: "temperature", unit: "°", decimals: 0 },
    );
    const icons: Record<string, string> = {
      "clear-night": "mdi:weather-night",
      partlycloudy: "mdi:weather-partly-cloudy",
      exceptional: "mdi:alert-circle-outline",
    };
    const state = this.hass?.states[c.weather ?? ""]?.state;
    return html`<button class="out-temp" ${this.press(tappable({ entity: c.weather ?? id }))}>
      <ha-icon
        .icon=${state ? (icons[state] ?? `mdi:weather-${state}`) : iconOf(this.hass, id)}
      ></ha-icon>
      <span class="num">${withUnit(v)}</span>
    </button>`;
  }

  /** The values at fixed places around the house. */
  private around(labels: Label[]) {
    const at = (...spots: Spot[]) =>
      spots.flatMap((s) => labels.filter((l) => l.spot === s)).map((l) => this.label(l, true));
    return html`<svg class="links" aria-hidden="true">
        ${labels.map((l) => svg`<path data-spot=${l.spot} style="--c:${l.color}"></path>`)}
      </svg>
      <div class="around top">${at("solar", "car")}</div>
      <div class="around side">${at("grid")}</div>
      <div class="around low">${at("home", "battery")}</div>`;
  }

  protected body(): unknown {
    const c = this.config;
    const labels = c.labels ? this.labels() : [];
    const pins = this.wide && !this.problem;
    return html`<div
        class="stage ${this.problem ? "none" : ""} ${c.drag ? "drag" : ""}"
        style=${c.height ? `--h:${c.height}px` : ""}
        role="img"
        aria-label=${`House. ${this.labels()
          .map((l) => `${l.name} ${l.value}`)
          .join(", ")}`}
        @pointerdown=${this.down}
        @pointermove=${this.move}
        @pointerup=${this.up}
        @pointercancel=${this.up}
        @dblclick=${() => this.scene?.reset()}
      >
        ${this.problem ? this.note(this.problem) : nothing}
      </div>
      ${
        labels.length
          ? pins
            ? this.around(labels)
            : html`<div class="row">${labels.map((l) => this.label(l))}</div>`
          : nothing
      }`;
  }

  getCardSize(): number {
    return 8;
  }

  static styles = [
    shell,
    css`
      ha-card {
        overflow: hidden;
      }
      .head {
        position: relative;
        z-index: 3;
      }
      /* The picture is dark in every theme. */
      ha-card:has(canvas) .head {
        color: #fbf5ff;
        text-shadow: 0 1px 6px rgb(0 0 0 / 0.55);
      }
      .out-temp {
        display: flex;
        align-items: center;
        gap: 7px;
        min-height: 34px;
        font-weight: 600;
        white-space: nowrap;
      }
      .body {
        position: static;
        display: flex;
        flex-direction: column;
        flex: 1;
      }
      /* The picture runs to the edges of the card, below the title. */
      .stage {
        position: relative;
        flex: 1 0 auto;
        overflow: hidden;
        margin: calc(var(--ir-pad) * -1) calc(var(--ir-pad) * -1) 0;
        min-height: var(--h, clamp(270px, 43cqw, 430px));
      }
      .head + .body .stage {
        margin-top: calc(var(--ir-pad) * -1 - 12px - 34px);
      }
      .stage:not(:has(+ .row)) {
        margin-bottom: calc(var(--ir-pad) * -1);
      }
      .head + .body .stage.none,
      .stage.none {
        min-height: 60px;
        margin: 0;
      }
      .drag {
        cursor: grab;
        touch-action: pan-y;
      }
      .drag:active {
        cursor: grabbing;
      }
      canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
      }
      .links,
      .around {
        position: absolute;
        z-index: 2;
        pointer-events: none;
      }
      .links {
        inset: 0;
        width: 100%;
        height: 100%;
      }
      .links path {
        fill: none;
        stroke: var(--c);
        stroke-width: 1.5;
        opacity: 0.7;
        transition: opacity 0.3s ease;
      }
      .links path.off {
        opacity: 0;
      }
      .around {
        display: flex;
        gap: 10px;
      }
      .top {
        inset: 14px var(--ir-pad) auto;
        justify-content: center;
      }
      .side {
        top: 50%;
        right: var(--ir-pad);
        translate: 0 -50%;
      }
      .low {
        inset: auto max(var(--ir-pad), 50% - 400px) var(--ir-pad);
        justify-content: space-between;
      }
      .around .pill-box {
        pointer-events: auto;
        white-space: nowrap;
        box-shadow: 0 0 16px color-mix(in srgb, var(--c) 26%, transparent);
      }
      .pill-box {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 7px 13px 7px 10px;
        border-radius: 14px;
        text-align: start;
        color: #fff;
        border: 1px solid color-mix(in srgb, var(--c) 62%, transparent);
        background: color-mix(in srgb, var(--c) 9%, rgb(9 4 22 / 0.82));
      }
      .pill-box.pill-box.idle {
        border-color: color-mix(in srgb, var(--c) 30%, transparent);
        box-shadow: none;
      }
      .pill-box ha-icon {
        color: var(--c);
      }
      .txt {
        display: grid;
        line-height: 1.22;
      }
      .txt small {
        font-size: 12px;
        color: rgb(255 255 255 / 0.76);
      }
      .txt b {
        font-size: 17px;
        font-weight: 700;
        color: color-mix(in srgb, var(--c) 82%, #fff);
      }
      .row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
        gap: 8px;
      }
      @container (max-width: 480px) {
        .row {
          grid-template-columns: 1fr 1fr;
        }
        .row > :last-child:nth-child(odd) {
          grid-column: 1 / -1;
        }
      }
    `,
  ];
}
