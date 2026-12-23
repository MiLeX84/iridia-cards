import type { Hass, HassEntity } from "./ha";
import { domainOf, isUnavailable } from "./ha";
import { formatNumber, toNumber } from "./format";

/** One thing on an entity that a slider can set. */
export interface Control {
  min: number;
  max: number;
  step: number;
  /** Undefined when off or not known. */
  value?: number;
  unit: string;
  on: boolean;
  available: boolean;
  set(value: number): void;
  toggle?(): void;
  /** Shown when it is not on. */
  offText?: string;
}

/** What a slider sets, when an entity has more than one thing to set. */
export const CONTROLS = [
  ["auto", "Automatic"],
  ["brightness", "Brightness"],
  ["color_temp", "Light warmth"],
  ["hue", "Light colour"],
  ["tilt", "Blind tilt"],
  ["low", "Lower target"],
  ["high", "Upper target"],
] as const;
export type ControlKind = (typeof CONTROLS)[number][0];

export const SLIDER_DOMAINS = [
  "light",
  "cover",
  "fan",
  "media_player",
  "climate",
  "humidifier",
  "water_heater",
  "valve",
  "number",
  "input_number",
] as const;

const pct = { min: 0, max: 100, step: 1, unit: "%" };

export function controlOf(
  hass: Hass | undefined,
  id: string | undefined,
  kind: ControlKind = "auto",
): Control | undefined {
  const e = id ? hass?.states[id] : undefined;
  if (!hass || !e) return undefined;
  const domain = domainOf(e.entity_id);
  const a = e.attributes;
  const n = (k: string) => toNumber(a[k]);
  const call = (service: string, data?: Record<string, unknown>, d = domain) =>
    void hass.callService?.(d, service, data, { entity_id: e.entity_id });
  const available = !isUnavailable(e);
  const base = { available, on: available && e.state !== "off" };
  const toggle = () => call("toggle");

  switch (domain) {
    case "light":
      return light(e, kind, base, call, toggle);
    case "cover": {
      const tilt = kind === "tilt";
      const value = n(tilt ? "current_tilt_position" : "current_position");
      return {
        ...base,
        ...pct,
        value: value ?? (e.state === "open" ? 100 : 0),
        on: e.state !== "closed" && available,
        offText: hass.formatEntityState?.({ ...e, state: "closed" }) ?? "Closed",
        set: (v) =>
          tilt
            ? call("set_cover_tilt_position", { tilt_position: v })
            : value === undefined
              ? call(v >= 50 ? "open_cover" : "close_cover")
              : call("set_cover_position", { position: v }),
        toggle,
      };
    }
    case "valve": {
      const value = n("current_position");
      return {
        ...base,
        ...pct,
        value: value ?? (e.state === "open" ? 100 : 0),
        on: e.state !== "closed" && available,
        offText: hass.formatEntityState?.({ ...e, state: "closed" }) ?? "Closed",
        set: (v) =>
          value === undefined
            ? call(v >= 50 ? "open_valve" : "close_valve")
            : call("set_valve_position", { position: v }),
        toggle,
      };
    }
    case "fan": {
      const value = n("percentage");
      return {
        ...base,
        ...pct,
        step: n("percentage_step") ?? 1,
        value: base.on ? (value ?? 100) : 0,
        set: (v) =>
          v <= 0
            ? call("turn_off")
            : value === undefined
              ? call("turn_on")
              : call("set_percentage", { percentage: Math.round(v) }),
        toggle,
      };
    }
    case "media_player": {
      const vol = n("volume_level");
      return {
        ...base,
        ...pct,
        value: vol === undefined ? undefined : Math.round(vol * 100),
        on: base.on && a.is_volume_muted !== true,
        set: (v) => call("volume_set", { volume_level: v / 100 }),
        toggle: () => call("volume_mute", { is_volume_muted: a.is_volume_muted !== true }),
      };
    }
    case "climate":
    case "water_heater": {
      const lo = n("target_temp_low");
      const hi = n("target_temp_high");
      const range = n("temperature") === undefined && lo !== undefined && hi !== undefined;
      const upper = kind === "high" || (kind === "auto" && e.state === "cool");
      return {
        ...base,
        min: n("min_temp") ?? 7,
        max: n("max_temp") ?? 35,
        step: n("target_temp_step") ?? 0.5,
        unit: hass.config?.unit_system?.temperature ?? "°C",
        value: range ? (upper ? hi : lo) : n("temperature"),
        set: (v) =>
          call(
            "set_temperature",
            range
              ? { target_temp_low: upper ? lo : v, target_temp_high: upper ? v : hi }
              : { temperature: v },
          ),
        toggle: domain === "climate" ? toggle : undefined,
      };
    }
    case "humidifier":
      return {
        ...base,
        ...pct,
        min: n("min_humidity") ?? 0,
        max: n("max_humidity") ?? 100,
        value: n("humidity"),
        set: (v) => call("set_humidity", { humidity: Math.round(v) }),
        toggle,
      };
    case "number":
    case "input_number":
      return {
        ...base,
        min: n("min") ?? 0,
        max: n("max") ?? 100,
        step: n("step") ?? 1,
        unit: (a.unit_of_measurement as string | undefined) ?? "",
        value: toNumber(e.state),
        set: (v) => call("set_value", { value: v }),
      };
    default:
      return undefined;
  }
}

function light(
  e: HassEntity,
  kind: ControlKind,
  base: { available: boolean; on: boolean },
  call: (service: string, data?: Record<string, unknown>) => void,
  toggle: () => void,
): Control {
  const a = e.attributes;
  if (kind === "color_temp")
    return {
      ...base,
      min: toNumber(a.min_color_temp_kelvin) ?? 2000,
      max: toNumber(a.max_color_temp_kelvin) ?? 6500,
      step: 50,
      unit: "K",
      value: toNumber(a.color_temp_kelvin),
      set: (v) => call("turn_on", { color_temp_kelvin: v }),
      toggle,
    };
  if (kind === "hue") {
    const hs = a.hs_color as [number, number] | null | undefined;
    return {
      ...base,
      min: 0,
      max: 360,
      step: 1,
      unit: "°",
      value: hs?.[0],
      set: (v) => call("turn_on", { hs_color: [v, Math.max(60, hs?.[1] ?? 100)] }),
      toggle,
    };
  }
  const modes = (a.supported_color_modes as string[] | undefined) ?? [];
  const dims = modes.some((m) => m !== "onoff");
  const b = toNumber(a.brightness);
  return {
    ...base,
    ...pct,
    value: base.on ? (b === undefined ? 100 : Math.max(1, Math.round(b / 2.55))) : 0,
    set: (v) =>
      v <= 0
        ? call("turn_off")
        : call("turn_on", dims || !modes.length ? { brightness_pct: v } : undefined),
    toggle,
  };
}

/** The colour that a light shines in, when it reports one. */
export function lightColor(e?: HassEntity): string | undefined {
  const rgb = e?.state === "on" ? (e.attributes.rgb_color as number[] | undefined) : undefined;
  return rgb?.length === 3 ? `rgb(${rgb.join(" ")})` : undefined;
}

export const stepDecimals = (step: number): number =>
  Math.min(3, (String(step).split(".")[1] ?? "").length);

export const snap = (v: number, c: Pick<Control, "min" | "max" | "step">): number => {
  const s = c.step > 0 ? c.step : 1;
  const n = c.min + Math.round((v - c.min) / s) * s;
  return Number(Math.min(c.max, Math.max(c.min, n)).toFixed(4));
};

export function controlText(hass: Hass | undefined, c: Control, v = c.value): string {
  if (!c.available) return "–";
  const off = c.offText ?? "Off";
  if (v === undefined || (v <= 0 && c.unit === "%" && !c.on)) return off;
  const gap = c.unit === "%" || c.unit.startsWith("°") ? "" : " ";
  return `${formatNumber(hass, v, c.unit === "%" ? 0 : stepDecimals(c.step))}${c.unit ? gap + c.unit : ""}`;
}
