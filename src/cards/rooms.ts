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
import { formatNumber, readValue } from "../core/format";
import {
  areaEntities,
  domainOf,
  isUnavailable,
  nameOf,
  type CardConfig,
  type Hass,
} from "../core/ha";
import { layer, type PopupConfig } from "../core/layer";
import { atMost, shell } from "../core/looks";
import {
  action,
  entity,
  flag,
  icon,
  items,
  list,
  number,
  text,
  type Options,
} from "../core/options";
import { iconOf, isActive, ruleOptions, type Rule } from "../core/tone";
import { formatOption, isTemplate, showValue, type ValueItem } from "../core/value";

interface Room extends Tappable {
  area?: string;
  name?: string;
  icon?: string;
  temperature?: string;
  humidity?: string;
  lights?: string[];
  manual_lights?: string[];
  alerts?: string[];
  scenes?: string[];
  exclude?: string[];
  cards?: CardConfig[];
  only_my_cards?: boolean;
  temperature_note?: string;
  cold_below?: number;
  warm_above?: number;
  humid_above?: number;
  ignore_comfort?: boolean;
  status?: string;
  status_text?: string;
  status_icon?: string;
  status_rules?: Rule[];
  status_attribute?: string;
  status_unit?: string;
  status_decimals?: number;
  status_format?: ValueItem["format"];
  popup?: PopupConfig;
}

interface Config extends BaseConfig {
  rooms?: (Room | string)[];
  columns?: number;
  humidity: boolean;
  temperature: boolean;
  lights: boolean;
  light_button: boolean;
  scene_buttons: boolean;
  alerts: boolean;
  color_by_comfort: boolean;
  room_popup: boolean;
  cold_below: number;
  warm_above: number;
  humid_above: number;
}

interface Filled {
  room: Room;
  name: string;
  icon: string;
  temperature?: string;
  humidity?: string;
  lights: string[];
  alerts: string[];
  scenes: string[];
  all: string[];
}

const roomOptions: Options = [
  { name: "area", label: "Area", selector: { area: {} }, help: "Fills in everything below." },
  text("name", "Name"),
  icon(),
  entity("temperature", "Temperature", ["sensor", "climate"]),
  entity("humidity", "Humidity", ["sensor", "climate"]),
  {
    name: "lights",
    label: "Lights",
    selector: { entity: { multiple: true, filter: [{ domain: ["light", "switch"] }] } },
  },
  {
    name: "manual_lights",
    label: "Lights that you only turn on by hand",
    selector: { entity: { multiple: true, filter: [{ domain: ["light", "switch"] }] } },
    help: "All on leaves these out. All off still turns them off.",
  },
  {
    name: "alerts",
    label: "Shows when on",
    selector: { entity: { multiple: true, filter: [{ domain: ["binary_sensor"] }] } },
    help: "For example a window or motion sensor.",
  },
  {
    name: "scenes",
    label: "Scenes",
    selector: { entity: { multiple: true, filter: [{ domain: ["scene", "script", "button"] }] } },
    help: "Buttons in the pop-up. Empty: the scenes of the area.",
  },
  {
    name: "exclude",
    label: "Leave out",
    selector: { entity: { multiple: true } },
    help: "Entities of the area that should not show.",
  },
  text("temperature_note", "Text next to the temperature"),
  number("cold_below", "Cold below", -20, 40, { step: 0.5 }),
  number("warm_above", "Warm above", 0, 60, { step: 0.5 }),
  number("humid_above", "Humid above", 0, 100, { unit: "%" }),
  {
    ...flag("ignore_comfort", "No comfort colours", false, "For example for a garden or an attic."),
    section: "content",
  },
  entity("status", "Extra line: entity"),
  text("status_text", "Extra line: text", {
    help: "{value} is the value, {name} an attribute of that name. May be a template.",
  }),
  icon("status_icon", "Extra line: icon"),
  text("status_attribute", "Extra line: attribute"),
  text("status_unit", "Extra line: unit"),
  number("status_decimals", "Extra line: decimals", 0, 5),
  formatOption("status_format", "Extra line: date or time as"),
  list("status_rules", "Extra line: colour rules", ruleOptions, "color", { subtitle: "label" }),
  action("tap_action", "Tap"),
  action("hold_action", "Hold"),
  {
    name: "cards",
    label: "Cards in the pop-up",
    selector: { cards: {} },
    help: "Any card, below what the pop-up already shows for the room.",
  },
  {
    ...flag("only_my_cards", "Pop-up with only my cards", false),
    section: "content",
  },
  {
    name: "popup",
    label: "Pop-up options",
    selector: { object: {} },
    yaml: true,
    help: "Options of iridia-popup, such as `mode: side` or `columns: 2`.",
  },
];

const classOf = (hass: Hass, id: string) => hass.states[id]?.attributes.device_class;

/** Finds a room's sensors and lights through its area. */
export function fillRoom(hass: Hass | undefined, room: Room): Filled {
  const area = room.area ? hass?.areas?.[room.area] : undefined;
  const all = (hass && room.area ? areaEntities(hass, room.area) : []).filter(
    (id) => !room.exclude?.includes(id),
  );
  const sensor = (cls: string) =>
    all.find((id) => domainOf(id) === "sensor" && hass && classOf(hass, id) === cls);
  return {
    room,
    name: room.name ?? area?.name ?? room.area ?? "Room",
    icon: room.icon ?? area?.icon ?? "mdi:sofa",
    temperature:
      room.temperature ??
      area?.temperature_entity_id ??
      sensor("temperature") ??
      all.find((id) => domainOf(id) === "climate"),
    humidity: room.humidity ?? area?.humidity_entity_id ?? sensor("humidity"),
    lights: room.lights ?? all.filter((id) => domainOf(id) === "light"),
    alerts:
      room.alerts ??
      all.filter(
        (id) =>
          domainOf(id) === "binary_sensor" &&
          hass &&
          ["window", "door", "moisture", "smoke", "gas"].includes(String(classOf(hass, id))),
      ),
    scenes: room.scenes ?? all.filter((id) => domainOf(id) === "scene"),
    all,
  };
}

/** The lights that "all on" turns on: not the ones that are only for turning on by hand. */
export const lightsForOn = (f: { room: Room; lights: string[] }): string[] =>
  f.lights.filter((id) => !f.room.manual_lights?.includes(id));

/** A scene's name without the room in front: "Kitchen Dinner" is "Dinner" in the kitchen. */
export function shortName(hass: Hass | undefined, id: string, room: string): string {
  const name = nameOf(hass, id);
  const cut = name.toLowerCase().startsWith(`${room.toLowerCase()} `);
  const rest = cut ? name.slice(room.length).replace(/^[\s:–-]+/, "") : "";
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : name;
}

/** The pop-up of a room: the automatic one, the person's own cards, or both. */
export function popupOf(f: Filled, hass?: Hass): PopupConfig {
  const { popup, cards = [], only_my_cards } = f.room;
  const auto = popup?.cards || only_my_cards ? [] : (roomPopup(f, hass).cards ?? []);
  return {
    title: f.name,
    icon: f.icon,
    ...popup,
    cards: [...auto, ...(popup?.cards ?? []), ...cards],
  };
}

/** What a room has: scenes, lights, blinds and heating, switches, a graph. */
export function roomPopup(f: Filled, hass?: Hass): PopupConfig {
  const sliders = f.all.filter((id) =>
    ["cover", "fan", "media_player", "humidifier"].includes(domainOf(id)),
  );
  const climate = f.all.filter((id) => domainOf(id) === "climate");
  const switches = f.all.filter((id) => ["switch", "lock", "input_boolean"].includes(domainOf(id)));
  const lights = f.lights;
  const sensors = [f.temperature, f.humidity].filter(
    (id): id is string => !!id && domainOf(id) === "sensor",
  );
  const flat = { look: "none" };
  const cards: CardConfig[] = [];
  const forOn = lightsForOn(f);
  if (lights.length > 1)
    cards.push({
      type: "custom:iridia-buttons",
      columns: 2,
      buttons: (forOn.length ? (["on", "off"] as const) : (["off"] as const)).map((to) => ({
        name: `All ${to}`,
        icon: to === "on" ? "mdi:lightbulb-group" : "mdi:lightbulb-group-off",
        tap_action: {
          action: "perform-action",
          perform_action: `homeassistant.turn_${to}`,
          target: { entity_id: to === "on" ? forOn : lights },
        },
      })),
      ...flat,
    });
  if (f.scenes.length)
    cards.push({
      type: "custom:iridia-buttons",
      buttons: f.scenes.map((entity) => ({ entity, name: shortName(hass, entity, f.name) })),
      ...flat,
    });
  if (lights.length)
    cards.push({
      type: "custom:iridia-slider",
      entities: lights,
      layout: lights.length > 1 && lights.length < 5 ? "columns" : "bars",
      ...flat,
    });
  if (climate.length)
    cards.push({ type: "custom:iridia-slider", entities: climate, layout: "dial", ...flat });
  if (sliders.length) cards.push({ type: "custom:iridia-slider", entities: sliders, ...flat });
  if (switches.length || f.alerts.length)
    cards.push({ type: "custom:iridia-tiles", entities: [...switches, ...f.alerts], ...flat });
  if (sensors.length)
    cards.push({ type: "custom:iridia-graph", entities: sensors, height: 190, ...flat });
  return { title: f.name, icon: f.icon, cards };
}

export class IridiaRooms extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-rooms",
    name: "Iridia Rooms",
    description: "A tile per room, filled in from your areas. A tap opens the room as a pop-up.",
    options: [
      ...headOptions,
      list("rooms", "Rooms", roomOptions, "area", {
        subtitle: "name",
        help: "Empty: every area that has a temperature or a light.",
        fill: (hass) =>
          Object.keys(hass.areas ?? {}).filter((area) => {
            const f = fillRoom(hass, { area });
            return f.temperature || f.lights.length;
          }),
      }),
      number("columns", "Columns", 1, 8, {
        help: "At most this many; fewer on a narrow screen. Empty: as many as fit.",
      }),
      flag("temperature", "Temperature", true),
      flag("humidity", "Humidity", true),
      flag("lights", "Lights that are on", true),
      flag("light_button", "Light button", true, "Turns the lights of the room off, or all on."),
      flag(
        "scene_buttons",
        "Scene buttons on the tile",
        false,
        "The first three scenes of the room.",
      ),
      flag("alerts", "Open windows and leaks", true),
      flag(
        "color_by_comfort",
        "Colour by comfort",
        true,
        "Blue when cold, orange when warm or humid.",
      ),
      flag(
        "room_popup",
        "Pop-up for each room",
        true,
        "Scenes, lights, blinds, heating, a graph and your own cards.",
      ),
      ...commonOptions,
      number("cold_below", "Cold below", -20, 40, { step: 0.5, default: 18, section: "look" }),
      number("warm_above", "Warm above", 0, 60, { step: 0.5, default: 25, section: "look" }),
      number("humid_above", "Humid above", 0, 100, { unit: "%", default: 65, section: "look" }),
      ...tapOptions,
    ],
    stub: () => ({ title: "Rooms" }),
    grid: { columns: 12, rows: "auto", min_columns: 4 },
  };

  static properties = { ...IridiaCard.properties, ran: { state: true } };

  /** The scene that was just started; shows a tick for a moment. */
  private ran?: string;
  private ranTimer?: ReturnType<typeof setTimeout>;
  private filled: Filled[] = [];
  private seen?: unknown[];

  protected configured(): void {
    this.seen = undefined;
  }

  private fill(): Filled[] {
    const h = this.hass;
    const now = [h?.areas, h?.entities, h?.devices, !!h, this.config.rooms];
    if (this.seen?.every((v, i) => v === now[i])) return this.filled;
    this.seen = now;
    const rooms: Room[] = this.config.rooms?.length
      ? (this.config.rooms as unknown[]).map(
          (r) => (typeof r === "string" ? { area: r } : r) as Room,
        )
      : Object.keys(h?.areas ?? {}).map((area) => ({ area }));
    const all = items<Room & { entity?: string }>(rooms).map((r) => fillRoom(h, r));
    this.filled = this.config.rooms?.length
      ? all
      : all.filter((f) => f.temperature || f.lights.length);
    return this.filled;
  }

  protected watched(): (string | undefined)[] {
    return this.fill().flatMap((f) => [
      f.temperature,
      f.humidity,
      f.room.status,
      ...f.lights,
      ...f.alerts,
    ]);
  }

  protected templates(): string[] {
    return this.fill().flatMap((f) => [f.room.status_text, f.room.status_icon].filter(isTemplate));
  }

  /** The extra line of a room. */
  private status(r: Room) {
    if (!r.status && !r.status_text) return nothing;
    const v = showValue(
      this.hass,
      {
        entity: r.status,
        icon: r.status_icon,
        rules: r.status_rules,
        second_text: r.status_text,
        second_attribute: r.status_attribute,
        second_unit: r.status_unit,
        second_decimals: r.status_decimals,
        second_format: r.status_format,
        // The words of a rule take the place of {value}.
        second_rules: r.status_rules,
      },
      this.rendered,
    );
    return html`<span
      class="soft status"
      style=${v.rule?.color ? `color:${this.color(v.rule.color)}` : ""}
    >
      ${v.icon ? html`<ha-icon .icon=${v.icon}></ha-icon>` : nothing}
      <span class="one">${(isTemplate(r.status_text) && v.rule?.label) || v.note}</span>
    </span>`;
  }

  private runScene(id: string): void {
    const d = domainOf(id);
    const service = d === "scene" || d === "script" ? "turn_on" : "press";
    void this.hass?.callService?.(d, service, {}, { entity_id: id });
    clearTimeout(this.ranTimer);
    this.ran = id;
    this.ranTimer = setTimeout(() => (this.ran = undefined), 1500);
  }

  private number(id: string | undefined, attribute: string) {
    if (!id) return undefined;
    const v = readValue(this.hass, id, domainOf(id) === "climate" ? { attribute } : undefined);
    return v.num;
  }

  protected act(item: Tappable & { filled?: Filled }, g: Gesture): void {
    const f = item.filled;
    if (f && item[`${g}_action`]?.action === "iridia-room") {
      layer().open(popupOf(f, this.hass), { source: this, hass: this.hass });
    } else super.act(item, g);
  }

  private lightsOn(f: Filled): string[] {
    return f.lights.filter(
      (id) => isActive(this.hass?.states[id]) || this.hass?.states[id]?.state === "on",
    );
  }

  private tile(f: Filled) {
    const c = this.config;
    const t = this.number(f.temperature, "current_temperature");
    const h = this.number(f.humidity, "current_humidity");
    const on = this.lightsOn(f);
    const alerts = c.alerts ? f.alerts.filter((id) => this.hass?.states[id]?.state === "on") : [];
    const r = f.room;
    const judge = c.color_by_comfort && !r.ignore_comfort;
    const cold = judge && t !== undefined && t < (r.cold_below ?? c.cold_below);
    const warm = judge && t !== undefined && t > (r.warm_above ?? c.warm_above);
    const humid = judge && h !== undefined && h > (r.humid_above ?? c.humid_above);
    const has = f.all.length + f.lights.length + f.scenes.length > 0;
    const hasPopup = !!r.popup || !!r.cards?.length || (c.room_popup && has);
    const item = {
      ...tappable(
        { ...f.room, entity: f.temperature },
        hasPopup ? { action: "iridia-room" } : undefined,
      ),
      filled: f,
    };
    const button = c.light_button && f.lights.length > 0;
    const scenes = c.scene_buttons ? f.scenes.slice(0, 3) : [];
    const parts = [
      c.humidity && h !== undefined
        ? html`<span class=${humid ? "humid" : ""}
            >${formatNumber(this.hass, h, 0)}%${humid ? " humid" : ""}</span
          >`
        : nothing,
      c.lights && on.length && !button
        ? html`<span>${on.length === 1 ? "1 light on" : `${on.length} lights on`}</span>`
        : nothing,
    ];
    const reachable = (on.length ? f.lights : lightsForOn(f)).some(
      (id) => !isUnavailable(this.hass?.states[id]),
    );
    return html`<div class="cell">
      <button
        class="tile room ${c.lights && on.length ? "lit" : ""}"
        style=${`padding-bottom:${13 + 53 * (Number(button) + scenes.length)}px`}
        ?disabled=${!canTap(item)}
        ${this.press(item)}
      >
        <span class="n"><ha-icon .icon=${f.icon}></ha-icon><span class="one">${f.name}</span></span>
        ${
          c.temperature
            ? html`<b class="big ${cold ? "cold" : warm ? "warm" : ""}"
                >${t === undefined ? "–" : html`${formatNumber(this.hass, t, 1)}°`}${
                  r.temperature_note
                    ? html`<small class="soft"> ${r.temperature_note}</small>`
                    : nothing
                }</b
              >`
            : nothing
        }
        <span class="soft sub">${parts}</span>
        ${this.status(r)}
        ${alerts.map(
          (id) =>
            html`<span class="alert one"
              >${this.hass?.states[id]?.attributes.friendly_name ?? id}</span
            >`,
        )}
      </button>
      ${
        scenes.length
          ? html`<div class="scenes ${button ? "up" : ""}">
              ${scenes.map((id) => {
                const name = shortName(this.hass, id, f.name);
                return html`<button
                  aria-label=${`${f.name}: ${name}`}
                  @click=${() => this.runScene(id)}
                >
                  <ha-icon .icon=${this.ran === id ? "mdi:check" : iconOf(this.hass, id)}></ha-icon>
                  <span class="one">${name}</span>
                </button>`;
              })}
            </div>`
          : nothing
      }
      ${
        button
          ? html`<button
              class="bulb ${on.length ? "on" : ""}"
              aria-label=${`${f.name}: turn lights ${on.length ? "off" : "on"}`}
              aria-pressed=${!!on.length}
              ?disabled=${!reachable}
              @click=${() => this.switchLights(f, on)}
            >
              <ha-icon .icon=${on.length ? "mdi:lightbulb" : "mdi:lightbulb-outline"}></ha-icon>
              ${on.length ? `${on.length} on` : "Off"}
            </button>`
          : nothing
      }
    </div>`;
  }

  /** Off when any light is on, else all on, except the ones for turning on by hand. */
  private switchLights(f: Filled, on: string[]): void {
    const target = on.length ? on : lightsForOn(f);
    if (!target.length) return;
    void this.hass?.callService?.(
      "homeassistant",
      on.length ? "turn_off" : "turn_on",
      {},
      { entity_id: target },
    );
  }

  protected body(): unknown {
    const rooms = this.fill();
    if (!rooms.length) return this.note("Add areas in Home Assistant, or add rooms to this card.");
    const n = this.config.columns;
    return html`<div class="rooms" style=${atMost(n, 140)}>${rooms.map((f) => this.tile(f))}</div>`;
  }

  getCardSize(): number {
    return 1 + 2 * Math.ceil(this.fill().length / 4);
  }

  static styles = [
    shell,
    css`
      .rooms {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 148px), 1fr));
        flex: 1;
        gap: 10px;
      }
      .cell {
        position: relative;
        display: grid;
      }
      .room {
        display: grid;
        gap: 4px;
        align-content: start;
        min-height: 112px;
        padding: 13px 14px;
        transition: background 0.2s;
      }
      .n {
        display: flex;
        align-items: center;
        gap: 7px;
        font-weight: 600;
      }
      .n ha-icon {
        color: var(--ir-soft);
        --mdc-icon-size: 20px;
      }
      .big {
        font-size: 25px;
      }
      .sub {
        display: flex;
        flex-wrap: wrap;
        gap: 0 10px;
      }
      .lit {
        background: color-mix(in srgb, var(--ir-accent) 22%, transparent);
        border-color: color-mix(in srgb, var(--ir-accent) 50%, transparent);
      }
      .cold {
        color: var(--ir-cool);
      }
      .warm,
      .humid,
      .alert {
        color: var(--ir-warn);
      }
      .alert {
        font-size: 14px;
      }
      .big small {
        font-weight: 400;
      }
      .status {
        display: flex;
        align-items: center;
        gap: 6px;
        --mdc-icon-size: 18px;
      }
      .scenes {
        position: absolute;
        inset: auto 10px 10px;
        display: grid;
        gap: 9px;
      }
      .scenes.up {
        bottom: 63px;
      }
      .scenes button {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        height: 44px;
        padding: 0 8px;
        border-radius: 14px;
        border: 1px solid var(--ir-track);
        font-weight: 600;
        --mdc-icon-size: 20px;
      }
      .scenes button:active {
        background: var(--ir-track);
      }
      .bulb {
        position: absolute;
        inset: auto 10px 10px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        border-radius: 14px;
        background: var(--ir-track);
        font-weight: 600;
        --mdc-icon-size: 20px;
      }
      .bulb.on {
        background: var(--ir-lights);
        color: #1d1408;
      }
      .bulb:disabled {
        opacity: 0.5;
      }
    `,
  ];
}
