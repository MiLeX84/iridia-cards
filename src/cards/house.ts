import { css, html, nothing, type PropertyValues } from "lit";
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
import { story, wayOf, type Way } from "../house/story";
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
  invert_car: boolean;
  labels: boolean;
  status: boolean;
  car_value: "connected" | "always";
  drag: boolean;
  show_car: boolean;
  falling: boolean;
  tolerance: number;
  solar_peak?: number;
  view: View;
  height?: number;
  wall_color?: string;
  roof_color?: string;
  bay_color?: string;
  door_color?: string;
  car_color?: string;
  car_top_color?: string;
  charger_color?: string;
  solar_color?: string;
  grid_color?: string;
  import_color?: string;
  battery_color?: string;
  home_color?: string;
  car_value_color?: string;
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
  value: [amount: string, unit: string];
  note?: string;
  /** For the small labels below the house. */
  way?: Way;
  extra?: string;
  color: string;
  entity?: string;
  active: boolean;
}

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
      flag(
        "status",
        "Line that says what goes on",
        true,
        "Such as: Solar covers the house, battery charging.",
      ),
      choice(
        "car_value",
        "Value of the car",
        [
          ["connected", "While it is plugged in or charging"],
          ["always", "Always"],
        ],
        "connected",
      ),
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
      flag(
        "invert_car",
        "Turn car around",
        false,
        "When your sensor is below zero while the car charges.",
      ),
      ...commonOptions,
      number("height", "Height of the picture", 160, 1200, {
        unit: "px",
        section: "look",
        help: "Empty: fits the width.",
      }),
      number("tolerance", "No flow below", 0, 1000, { unit: "W", default: 15, section: "look" }),
      number("solar_peak", "Solar power at full glow", 500, 50000, {
        unit: "W",
        section: "look",
        help: "The panels glow more the more they give. Empty: 400 W for each panel.",
      }),
      paint("solar_color", "Solar power"),
      paint("grid_color", "Power to the grid"),
      paint("import_color", "Power from the grid"),
      paint("battery_color", "Battery power"),
      paint("home_color", "Home power"),
      paint("car_value_color", "Car power"),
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
  private problem?: string;
  private sizes?: ResizeObserver;
  private sight?: IntersectionObserver;
  private inView = false;
  private late?: ReturnType<typeof setTimeout>;
  private rest?: ReturnType<typeof setTimeout>;
  private grip?: { x: number; from: number; id: number };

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

  /** The colour of one kind of power: its cable, its number and its label. */
  private tone(spot: Spot): string {
    const c = this.config;
    const own = {
      solar: c.solar_color,
      grid: c.grid_color,
      battery: c.battery_color,
      home: c.home_color,
      car: c.car_value_color,
    }[spot];
    return this.color(own, this.color(spot === "grid" ? "export" : spot));
  }

  private get importTone(): string {
    const c = this.config;
    return this.color(c.import_color, c.grid_color ? this.tone("grid") : this.color("import"));
  }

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
      solar: rgb(this.tone("solar")),
      grid: rgb(this.tone("grid")),
      gridIn: rgb(this.importTone),
      battery: rgb(this.tone("battery")),
      home: rgb(this.tone("home")),
      car: rgb(this.tone("car")),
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
            font: getComputedStyle(this).fontFamily || "sans-serif",
            foot: this.config.labels ? 52 : 0,
            head: this.config.status ? 68 : 0,
            peak:
              this.config.solar_peak ||
              Math.max(1000, 400 * this.house.panels.reduce((t, p) => t + p.count, 0)),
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
  }

  // ── Values ───────────────────────────────────────────────────────────────

  private power() {
    const c = this.config;
    const h = this.hass;
    const solar = this.solar.reduce((t, id) => t + Math.max(0, watts(h, id) ?? 0), 0);
    const grid =
      (watts(h, c.grid) ?? 0) * (c.invert_grid ? -1 : 1) - Math.abs(watts(h, c.grid_export) ?? 0);
    const battery = (watts(h, c.battery) ?? 0) * (c.invert_battery ? -1 : 1);
    const car = (watts(h, c.car) ?? 0) * (c.invert_car ? -1 : 1);
    const home = Math.max(0, watts(h, c.home) ?? solar + grid + battery - car);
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

  private get plugged(): boolean {
    const c = this.config;
    return carIsHere(this.hass?.states[c.car_status ?? c.car_here ?? ""]?.state ?? "off");
  }

  private now(): Live {
    const c = this.config;
    const s = this.hass?.states ?? {};
    const night = s[c.sun]?.state === "below_horizon";
    const sky = skyOf(s[c.weather ?? ""]?.state);
    const p = this.power();
    const labels = c.labels ? this.labels() : [];
    return {
      ...p,
      texts: Object.fromEntries(
        labels.map((l) => [l.spot, { value: l.value[0], unit: l.value[1] }]),
      ),
      least: Math.max(1, c.tolerance),
      level: this.level,
      carHere: this.carHere() || Math.abs(p.car) >= Math.max(50, c.tolerance),
      plugged: this.plugged,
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
    const show = (w: number) => formatPower(this.hass, Math.abs(w), 1);
    const out: Label[] = [];
    const add = (l: Label) => out.push(l);
    if (this.solar.length)
      add({
        spot: "solar",
        icon: "mdi:solar-power",
        name: "Solar",
        value: show(p.solar),
        color: this.tone("solar"),
        entity: this.solar[0],
        active: p.solar >= least,
      });
    if (c.battery ?? c.battery_level) {
      const level = this.level;
      const way = wayOf("battery", p.battery, least);
      const does = way?.word ?? "Idle";
      const extra = level === undefined ? undefined : `${formatNumber(this.hass, level, 0)}%`;
      add({
        spot: "battery",
        icon: does === "Charging" ? "mdi:battery-charging" : "mdi:battery",
        name: "Battery",
        value: show(p.battery),
        note: [extra, does].filter(Boolean).join(" · "),
        way,
        extra,
        color: this.tone("battery"),
        entity: c.battery ?? c.battery_level,
        active: !!way,
      });
    }
    if (c.grid ?? c.grid_export) {
      const way = wayOf("grid", p.grid, least);
      add({
        spot: "grid",
        icon: "mdi:transmission-tower",
        name: "Grid",
        value: show(p.grid),
        note: way?.word ?? "Idle",
        way,
        color: p.grid >= least ? this.importTone : this.tone("grid"),
        entity: c.grid ?? c.grid_export,
        active: !!way,
      });
    }
    if (c.home || out.length)
      add({
        spot: "home",
        icon: "mdi:home-lightning-bolt",
        name: "Home",
        value: show(p.home),
        color: this.tone("home"),
        entity: c.home,
        active: p.home >= least,
      });
    const shown = c.car_value === "always" || this.plugged || Math.abs(p.car) >= least;
    if ((c.car ?? c.car_here) && shown) {
      const status = c.car_status ? withUnit(readValue(this.hass, c.car_status)) : undefined;
      const way = wayOf("car", p.car, least);
      add({
        spot: "car",
        icon: "mdi:car-electric",
        name: "Car",
        value: show(p.car),
        note: status ?? way?.word ?? (this.carHere() ? "There" : "Away"),
        way: way ?? (c.car_status && this.plugged ? { word: "Plugged in" } : undefined),
        color: this.tone("car"),
        entity: c.car ?? c.car_here,
        active: !!way,
      });
    }
    return out;
  }

  // ── Turning ──────────────────────────────────────────────────────────────

  private down = (e: PointerEvent): void => {
    if (!this.config.drag || !this.scene || e.button) return;
    this.grip = { x: e.clientX, from: e.clientX, id: e.pointerId };
    clearTimeout(this.rest);
  };

  private move = (e: PointerEvent): void => {
    if (!this.grip) return;
    const stage = e.currentTarget as HTMLElement;
    // Until it is clearly a drag, a tap on a value still counts.
    if (!stage.hasPointerCapture(this.grip.id)) {
      if (Math.abs(e.clientX - this.grip.from) < 6) return;
      stage.setPointerCapture(this.grip.id);
    }
    this.scene?.drag((this.grip.x - e.clientX) * 0.007);
    this.grip.x = e.clientX;
  };

  private up = (): void => {
    if (!this.grip) return;
    this.grip = undefined;
    this.rest = setTimeout(() => this.scene?.reset(), 15000);
  };

  // ── Drawing ──────────────────────────────────────────────────────────────

  /** `below`: the small ones under the house. */
  private label(l: Label, below = false) {
    return html`<button
      class="pill-box ${l.active ? "" : "idle"}"
      data-spot=${l.spot}
      style="--c:${l.color}"
      aria-label=${`${l.name}: ${l.value.join(" ")}${l.note ? `, ${l.note}` : ""}`}
      ${this.press(tappable({ entity: l.entity } as Tappable))}
    >
      <ha-icon .icon=${l.icon}></ha-icon>
      <span class="txt">
        <small class="one name">${l.name}</small>
        <b class="num">${below && !l.active ? "Idle" : l.value.join(" ")}</b>
        ${
          below
            ? l.way || l.extra
              ? html`<small class="does">
                  ${
                    l.way
                      ? html`<span class="way">
                          ${l.way.arrow ? html`<ha-icon .icon=${`mdi:arrow-${l.way.arrow}`}></ha-icon>` : nothing}${l.way.word}
                        </span>`
                      : nothing
                  }
                  ${l.extra ? html`<span class="more">${l.extra}</span>` : nothing}
                </small>`
              : nothing
            : l.note
              ? html`<small class="one">${l.note}</small>`
              : nothing
        }
      </span>
    </button>`;
  }

  /** One line that says what goes on. */
  private status() {
    const c = this.config;
    if (!c.status || !(c.grid ?? c.grid_export ?? c.battery ?? this.solar[0])) return nothing;
    const grid = watts(this.hass, c.grid) ?? watts(this.hass, c.grid_export);
    const s = story(
      this.power(),
      c.tolerance,
      (w) => formatPower(this.hass, Math.abs(w), 1).join(" "),
      grid !== undefined,
    );
    const tone =
      s.tone === "import"
        ? this.importTone
        : s.tone && this.tone(s.tone === "export" ? "grid" : s.tone);
    return html`<p class="says" style=${tone ? `--c:${tone}` : ""}>
      <b>${s.lead}</b>${s.rest ? `, ${s.rest}` : ""}
    </p>`;
  }

  /** A tap on a value that is written on the house counts too. */
  private link(): void {
    for (const el of this.renderRoot.querySelectorAll<HTMLElement>(".spot")) {
      const at = this.spots[el.dataset.spot as Spot];
      el.hidden = !at?.seen;
      for (const [k, v] of Object.entries({
        left: at?.x,
        top: at?.y,
        width: at?.w,
        height: at?.h,
      }))
        el.style.setProperty(k, at?.seen ? `${v}px` : "");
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

  protected body(): unknown {
    const c = this.config;
    const labels = c.labels ? this.labels() : [];
    const at = (...spots: Spot[]) => labels.filter((l) => spots.includes(l.spot));
    return html`<div
        class="stage ${this.problem ? "none" : ""} ${c.drag ? "drag" : ""}"
        style=${c.height ? `--h:${c.height}px` : ""}
        role="group"
        aria-label="House"
        @pointerdown=${this.down}
        @pointermove=${this.move}
        @pointerup=${this.up}
        @pointercancel=${this.up}
        @dblclick=${() => this.scene?.reset()}
      >
        ${
          this.problem
            ? this.note(this.problem)
            : html`${this.status()}
                ${labels.map(
                  (l) =>
                    html`<i
                      class="spot"
                      hidden
                      aria-hidden="true"
                      data-spot=${l.spot}
                      ${this.press(tappable({ entity: l.entity } as Tappable))}
                    ></i>`,
                )}
                <div class="float">
                  ${at("solar", "home", "car", "battery", "grid").map((l) => this.label(l, true))}
                </div>`
        }
      </div>
      ${
        this.problem && labels.length
          ? html`${this.status()}
              <div class="row">${labels.map((l) => this.label(l))}</div>`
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
        min-height: var(--h, clamp(278px, 60cqw + 14px, 384px));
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
      .says {
        margin: 0;
        font-size: 13.5px;
        line-height: 1.3;
        color: var(--ir-soft);
      }
      .says b {
        font-weight: 600;
        color: var(--c, inherit);
      }
      .none ~ .says {
        margin-block: 8px;
      }
      /* Below the title, in line with it */
      .stage .says {
        position: absolute;
        z-index: 2;
        inset: calc(var(--ir-pad) + 30px) var(--ir-pad) auto;
        color: rgb(251 245 255 / 0.84);
        text-shadow: 0 1px 5px rgb(0 0 0 / 0.7);
        pointer-events: none;
      }
      ha-card:has(.head > ha-icon:first-child) .stage .says {
        padding-inline-start: 31px;
      }
      ha-card:not(:has(.head)) .stage .says {
        top: var(--ir-pad);
      }
      .spot {
        position: absolute;
        z-index: 1;
      }
      /* The same values as small labels below the house, easy to read from every side */
      .float {
        position: absolute;
        z-index: 2;
        inset: auto 0 0;
        padding: 10px;
        display: flex;
        justify-content: space-between;
        align-items: stretch;
        gap: 6px 4px;
        pointer-events: none;
      }
      .float .pill-box {
        pointer-events: auto;
        white-space: nowrap;
        cursor: pointer;
        gap: 5px;
        min-height: 38px;
        padding: 2px 9px 2px 7px;
        border-radius: 13px;
      }
      .float .pill-box > ha-icon {
        --mdc-icon-size: 18px;
      }
      .float .name {
        display: none;
      }
      .float .does {
        display: flex;
        align-items: center;
        gap: 3px;
        font-size: 11px;
        line-height: 1.2;
        color: rgb(255 255 255 / 0.86);
      }
      .way {
        display: flex;
        align-items: center;
        gap: 2px;
      }
      .way ha-icon {
        --mdc-icon-size: 12px;
        margin-inline-start: -1px;
        color: inherit;
      }
      .way + .more::before {
        content: "· ";
      }
      .float .idle b,
      .float .idle > ha-icon {
        opacity: 0.6;
      }
      .float .txt b {
        font-size: 13.5px;
      }
      @container (max-width: 520px) {
        .float .pill-box > ha-icon {
          --mdc-icon-size: 16px;
        }
      }
      @container (max-width: 480px) {
        /* Five next to each other on a phone: the icon and the numbers above, the word below */
        .stage .says {
          font-size: 12.5px;
        }
        .float {
          padding: 8px 5px;
          gap: 4px 2px;
        }
        .float .pill-box {
          display: grid;
          grid-template: "icon num more" auto "way way way" auto / auto auto 1fr;
          align-content: center;
          gap: 0 2px;
          padding: 2px 5px 2px 4px;
        }
        .float .pill-box > ha-icon {
          --mdc-icon-size: 13px;
        }
        .float .txt,
        .float .does {
          display: contents;
        }
        .float .txt b {
          grid-area: num;
          font-size: 11.5px;
        }
        .float .more,
        .float .way {
          font-size: 10.5px;
          letter-spacing: -0.01em;
          color: rgb(255 255 255 / 0.86);
        }
        .float .more {
          grid-area: more;
        }
        .float .way {
          grid-area: way;
        }
        .way + .more::before {
          content: none;
        }
      }
      @container (max-width: 322px) {
        .float {
          flex-wrap: wrap-reverse;
        }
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
        color: var(--c);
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
