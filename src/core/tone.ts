import type { Hass, HassEntity } from "./ha";
import { domainOf, isUnavailable } from "./ha";
import { toNumber } from "./format";
import { colour, icon, number, text, type Options } from "./options";

/** "When the value is above/below/equal to this, use this colour." */
export interface Rule {
  above?: number;
  below?: number;
  state?: string | string[];
  state_not?: string | string[];
  color?: string;
  icon?: string;
  label?: string;
  note?: string;
}

/** The part of a rule that says when it fits. */
export const whenOptions: Options = [
  number("above", "Above", -100000, 100000, { step: 0.1 }),
  number("below", "Below", -100000, 100000, { step: 0.1 }),
  text("state", "Or: exactly this state", { help: "In YAML also a list of states." }),
  text("state_not", "Or: any state but this", { help: "In YAML also a list of states." }),
];

export const ruleOptions: Options = [
  ...whenOptions,
  colour("color", "Colour"),
  icon("icon", "Icon to show instead"),
  text("label", "Text to show instead"),
  text("note", "Text on the second line"),
];

const among = (list: string | string[], raw: unknown): boolean =>
  [list].flat().some((s) => String(s) === String(raw));

/** The last rule that fits wins, so rules can go from mild to serious. */
export function matchRule(rules: Rule[] | undefined, raw: unknown): Rule | undefined {
  const n = toNumber(raw);
  let hit: Rule | undefined;
  for (const r of rules ?? []) {
    if (r.state !== undefined && !among(r.state, raw)) continue;
    if (r.state_not !== undefined && among(r.state_not, raw)) continue;
    if (r.above !== undefined && !(n !== undefined && n > r.above)) continue;
    if (r.below !== undefined && !(n !== undefined && n < r.below)) continue;
    if ([r.state, r.state_not, r.above, r.below].every((x) => x === undefined)) continue;
    hit = r;
  }
  return hit;
}

const IDLE = new Set([
  "off",
  "closed",
  "locked",
  "not_home",
  "idle",
  "standby",
  "paused",
  "docked",
  "disarmed",
  "clear",
]);
const TOGGLES = new Set([
  "light",
  "switch",
  "fan",
  "input_boolean",
  "automation",
  "humidifier",
  "siren",
  "cover",
  "valve",
  "media_player",
  "climate",
  "group",
]);
const RUNS = new Set(["scene", "script", "button", "input_button"]);
const STATEFUL = new Set([
  ...TOGGLES,
  "lock",
  "binary_sensor",
  "person",
  "vacuum",
  "lawn_mower",
  "alarm_control_panel",
  "device_tracker",
  "timer",
]);

export const canToggle = (id: string): boolean => TOGGLES.has(domainOf(id));
export const canRun = (id: string): boolean => RUNS.has(domainOf(id));
export const isStateful = (id: string): boolean => STATEFUL.has(domainOf(id));

export const isActive = (e?: HassEntity): boolean =>
  !!e && !isUnavailable(e) && isStateful(e.entity_id) && !IDLE.has(e.state);

/** Icon for an entity: its own, or one for its kind. Home Assistant fills in the rest. */
export function iconOf(hass: Hass | undefined, id?: string): string {
  const e = id ? hass?.states[id] : undefined;
  const own = e?.attributes.icon as string | undefined;
  if (own) return own;
  if (!e) return "mdi:help-circle-outline";
  const cls = String(e.attributes.device_class ?? "");
  const on = !IDLE.has(e.state);
  const byClass: Record<string, string> = {
    temperature: "mdi:thermometer",
    humidity: "mdi:water-percent",
    battery: "mdi:battery",
    power: "mdi:flash",
    energy: "mdi:lightning-bolt",
    illuminance: "mdi:brightness-5",
    carbon_dioxide: "mdi:molecule-co2",
    carbon_monoxide: "mdi:molecule-co",
    pressure: "mdi:gauge",
    wind_speed: "mdi:weather-windy",
    gas: "mdi:meter-gas",
    water: "mdi:water",
    monetary: "mdi:cash",
    timestamp: "mdi:clock-outline",
    motion: on ? "mdi:motion-sensor" : "mdi:motion-sensor-off",
    occupancy: on ? "mdi:home" : "mdi:home-outline",
    door: on ? "mdi:door-open" : "mdi:door-closed",
    window: on ? "mdi:window-open" : "mdi:window-closed",
    moisture: on ? "mdi:water" : "mdi:water-off",
    smoke: "mdi:smoke-detector",
    garage: on ? "mdi:garage-open" : "mdi:garage",
  };
  if (byClass[cls]) return byClass[cls];
  const byDomain: Record<string, string> = {
    light: "mdi:lightbulb",
    switch: "mdi:toggle-switch-variant",
    fan: "mdi:fan",
    cover: on ? "mdi:blinds-open" : "mdi:blinds",
    lock: on ? "mdi:lock-open-variant" : "mdi:lock",
    climate: "mdi:thermostat",
    media_player: "mdi:speaker",
    scene: "mdi:palette",
    script: "mdi:script-text",
    automation: "mdi:robot",
    input_boolean: "mdi:toggle-switch-variant",
    button: "mdi:gesture-tap-button",
    input_button: "mdi:gesture-tap-button",
    person: "mdi:account",
    device_tracker: "mdi:map-marker",
    vacuum: "mdi:robot-vacuum",
    lawn_mower: "mdi:robot-mower",
    camera: "mdi:cctv",
    weather: "mdi:weather-partly-cloudy",
    humidifier: "mdi:air-humidifier",
    valve: "mdi:valve",
    sun: "mdi:white-balance-sunny",
    water_heater: "mdi:water-boiler",
    alarm_control_panel: "mdi:shield-home",
    number: "mdi:tune-variant",
    input_number: "mdi:tune-variant",
    select: "mdi:format-list-bulleted",
    input_select: "mdi:format-list-bulleted",
    timer: "mdi:timer-outline",
    todo: "mdi:clipboard-list",
    calendar: "mdi:calendar",
    update: "mdi:package-up",
  };
  return byDomain[domainOf(e.entity_id)] ?? "mdi:eye";
}
