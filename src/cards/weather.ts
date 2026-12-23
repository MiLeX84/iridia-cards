import { css, html, nothing } from "lit";
import { tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { weatherSvg } from "../classic/card/weather-svg";
import { formatDay, formatHour, formatNumber, toNumber } from "../core/format";
import { domainOf, isUnavailable, nameOf, pick, type Unsubscribe } from "../core/ha";
import { shell } from "../core/looks";
import { choice, entity, flag, number } from "../core/options";

type Kind = "daily" | "hourly" | "twice_daily";

interface Forecast {
  datetime: string;
  condition?: string;
  temperature?: number | null;
  templow?: number | null;
  precipitation?: number | null;
  precipitation_probability?: number | null;
  wind_speed?: number | null;
  is_daytime?: boolean;
}

interface Config extends BaseConfig {
  entity: string;
  forecast: "daily" | "hourly" | "both" | "none";
  current: boolean;
  details: boolean;
  rain: boolean;
  wind: boolean;
  days: number;
  hours: number;
}

const FEATURE: Record<Kind, number> = { daily: 1, hourly: 2, twice_daily: 4 };

/** Colour for a temperature in °C, cold to hot. */
export function heat(t: number): string {
  const stops: [number, number, number, number][] = [
    [-10, 126, 150, 250],
    [0, 108, 195, 255],
    [10, 95, 214, 192],
    [18, 255, 214, 92],
    [26, 255, 154, 77],
    [35, 242, 100, 90],
  ];
  if (t <= stops[0][0]) return `rgb(${stops[0].slice(1).join(" ")})`;
  for (let i = 1; i < stops.length; i++) {
    const [b, ...hi] = stops[i];
    const [a, ...lo] = stops[i - 1];
    if (t <= b) {
      const k = (t - a) / (b - a);
      return `rgb(${lo.map((v, j) => Math.round(v + (hi[j] - v) * k)).join(" ")})`;
    }
  }
  return `rgb(${stops[stops.length - 1].slice(1).join(" ")})`;
}

export class IridiaWeather extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-weather",
    name: "Iridia Weather",
    description:
      "The weather now, the coming hours, and the coming days with a temperature bar each.",
    options: [
      ...headOptions,
      entity("entity", "Weather", ["weather"], { required: true }),
      choice(
        "forecast",
        "Forecast",
        [
          ["both", "Hours and days"],
          ["daily", "Days"],
          ["hourly", "Hours"],
          ["none", "None"],
        ],
        "both",
      ),
      number("days", "Days", 1, 16, { default: 5 }),
      number("hours", "Hours", 1, 72, { default: 24 }),
      flag("current", "Weather now", true),
      flag("details", "Humidity, wind and pressure", true),
      flag("rain", "Rain", true),
      flag("wind", "Wind in the forecast", false),
      ...commonOptions,
      ...tapOptions,
    ],
    stub: (hass) => ({
      entity: pick(hass, 1, (e) => domainOf(e.entity_id) === "weather")[0] ?? "weather.home",
    }),
    suggest: (_h, id) => (domainOf(id) === "weather" ? { entity: id } : null),
    grid: { columns: 12, rows: "auto", min_columns: 4 },
  };

  static properties = { ...IridiaCard.properties, got: { state: true } };

  private got: Partial<Record<Kind, Forecast[]>> = {};
  private subs = new Map<Kind, Promise<Unsubscribe | undefined>>();
  private subFor = "";

  protected watched(): string[] {
    return [this.config.entity];
  }

  protected updated(): void {
    this.subscribe();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.drop();
  }

  private drop(): void {
    this.subFor = "";
    for (const s of this.subs.values()) void s.then((off) => off?.());
    this.subs.clear();
  }

  private subscribe(): void {
    const { entity: id, forecast } = this.config;
    const e = this.hass?.states[id];
    if (!e || !this.isConnected) return;
    const can = toNumber(e.attributes.supported_features) ?? 0;
    const kinds: Kind[] = [];
    if (forecast !== "daily" && forecast !== "none" && can & FEATURE.hourly) kinds.push("hourly");
    if (forecast !== "hourly" && forecast !== "none") {
      if (can & FEATURE.daily) kinds.push("daily");
      else if (can & FEATURE.twice_daily) kinds.push("twice_daily");
    }
    const key = `${id}|${kinds.join()}`;
    if (key === this.subFor) return;
    this.drop();
    this.subFor = key;
    this.got = {};
    for (const kind of kinds) {
      const sub = this.hass?.connection
        ?.subscribeMessage<{ forecast: Forecast[] | null }>(
          (m) => (this.got = { ...this.got, [kind]: m.forecast ?? [] }),
          { type: "weather/subscribe_forecast", forecast_type: kind, entity_id: id },
        )
        .catch((err: unknown) => {
          console.warn("[iridia-weather]", err);
          return undefined;
        });
      if (sub) this.subs.set(kind, sub);
    }
  }

  private isNight(t: number): boolean {
    const sun = this.hass?.states["sun.sun"];
    const rise = Date.parse(String(sun?.attributes.next_rising));
    const set = Date.parse(String(sun?.attributes.next_setting));
    if (!Number.isFinite(rise) || !Number.isFinite(set)) {
      const h = new Date(t).getHours();
      return h < 6 || h >= 21;
    }
    const day = 86400_000;
    const at = (x: number) => ((x % day) + day) % day;
    const [r, s, n] = [at(rise), at(set), at(t)];
    return r < s ? n < r || n >= s : n >= s && n < r;
  }

  private temp(t: number | null | undefined, decimals = 0): string {
    return t === null || t === undefined ? "–" : `${formatNumber(this.hass, t, decimals)}°`;
  }

  private celsius(t: number): number {
    const unit = String(this.hass?.states[this.config.entity]?.attributes.temperature_unit ?? "");
    return unit.includes("F") ? ((t - 32) * 5) / 9 : t;
  }

  private condition(c?: string): string {
    if (!c) return "";
    const key = `component.weather.entity_component._.state.${c}`;
    return this.hass?.localize?.(key) || c.replace(/-/g, " ");
  }

  protected body(): unknown {
    const c = this.config;
    const e = this.hass?.states[c.entity];
    if (!e) return this.note(`${c.entity} was not found.`);
    const now = Date.now();
    const hours = (this.got.hourly ?? [])
      .filter((f) => Date.parse(f.datetime) > now - 3600_000)
      .slice(0, c.hours);
    const days = (this.got.daily ?? this.twice()).slice(0, c.days);
    return html`
      ${c.current ? this.now() : nothing} ${hours.length ? this.hourly(hours) : nothing}
      ${days.length ? this.daily(days) : nothing}
    `;
  }

  /** Day and night halves put together, for services that only give those. */
  private twice(): Forecast[] {
    const days = new Map<string, Forecast>();
    for (const f of this.got.twice_daily ?? []) {
      const key = new Date(f.datetime).toDateString();
      const d = days.get(key);
      if (!d) days.set(key, { ...f, templow: f.is_daytime === false ? f.temperature : f.templow });
      else if (f.is_daytime === false) d.templow = f.temperature;
    }
    return [...days.values()];
  }

  private now() {
    const e = this.hass!.states[this.config.entity];
    const a = e.attributes;
    const n = (k: string) => toNumber(a[k]);
    const facts: [string, string][] = [];
    if (n("humidity") !== undefined)
      facts.push(["mdi:water-percent", `${formatNumber(this.hass, n("humidity")!, 0)}%`]);
    if (n("wind_speed") !== undefined)
      facts.push([
        "mdi:weather-windy",
        `${formatNumber(this.hass, n("wind_speed")!, 0)} ${String(a.wind_speed_unit ?? "")}`,
      ]);
    if (n("pressure") !== undefined)
      facts.push([
        "mdi:gauge",
        `${formatNumber(this.hass, n("pressure")!, 0)} ${String(a.pressure_unit ?? "")}`,
      ]);
    return html`<button class="now" ${this.press(tappable({ entity: this.config.entity }))}>
      <span class="ic">${weatherSvg(e.state, this.isNight(Date.now()))}</span>
      <span class="t">
        <b class="big">${isUnavailable(e) ? "–" : this.temp(n("temperature"), 1)}</b>
        <span class="one"
          >${this.condition(e.state)}${this.config.title ? nothing : html`<span class="soft"> · ${nameOf(this.hass, this.config.entity)}</span>`}</span
        >
      </span>
      ${
        this.config.details
          ? html`<span class="facts soft num"
              >${facts.map(([ic, v]) => html`<span><ha-icon .icon=${ic}></ha-icon>${v}</span>`)}</span
            >`
          : nothing
      }
    </button>`;
  }

  private rainText(f: Forecast): string {
    const mm = f.precipitation ?? 0;
    const unit = String(
      this.hass?.states[this.config.entity]?.attributes.precipitation_unit ?? "mm",
    );
    if (mm > 0) return `${formatNumber(this.hass, mm, mm < 10 ? 1 : 0)} ${unit}`;
    const p = f.precipitation_probability ?? 0;
    return p >= 10 ? `${Math.round(p)}%` : "";
  }

  private hourly(list: Forecast[]) {
    const c = this.config;
    return html`<div class="hours tile" tabindex="0" role="list" aria-label="Coming hours">
      ${list.map((f) => {
        const t = Date.parse(f.datetime);
        return html`<div role="listitem">
          <span class="soft num">${formatHour(this.hass, t)}</span>
          <span class="ic">${weatherSvg(f.condition, this.isNight(t))}</span>
          <b class="num">${this.temp(f.temperature)}</b>
          ${c.rain ? html`<small class="rain num">${this.rainText(f)}</small>` : nothing}
          ${c.wind && f.wind_speed ? html`<small class="soft num">${Math.round(f.wind_speed)}</small>` : nothing}
        </div>`;
      })}
    </div>`;
  }

  private daily(list: Forecast[]) {
    const c = this.config;
    const all = list.flatMap((f) =>
      [f.temperature, f.templow].filter((t): t is number => typeof t === "number"),
    );
    const min = Math.min(...all);
    const span = Math.max(1, Math.max(...all) - min);
    return html`<div class="days" role="list" aria-label="Coming days">
      ${list.map((f) => {
        const hi = f.temperature ?? min;
        const lo = f.templow ?? hi;
        const today = new Date(f.datetime).toDateString() === new Date().toDateString();
        const bar = `left:${((lo - min) / span) * 100}%;right:${100 - ((hi - min) / span) * 100}%;background:linear-gradient(to right,${heat(this.celsius(lo))},${heat(this.celsius(hi))})`;
        return html`<div role="listitem">
          <span class="d"
            >${today ? "Today" : formatDay(this.hass, Date.parse(f.datetime), { weekday: "short" })}</span
          >
          <span class="ic">${weatherSvg(f.condition)}</span>
          ${c.rain ? html`<small class="rain num">${this.rainText(f)}</small>` : nothing}
          ${c.wind ? html`<small class="soft num">${f.wind_speed ? Math.round(f.wind_speed) : ""}</small>` : nothing}
          <span class="soft num lo">${f.templow === undefined ? "" : this.temp(f.templow)}</span>
          <span class="bar"><i style=${bar}></i></span>
          <b class="num">${this.temp(f.temperature)}</b>
        </div>`;
      })}
    </div>`;
  }

  getCardSize(): number {
    return 6;
  }

  static styles = [
    shell,
    css`
      .ic {
        display: grid;
        place-items: center;
      }
      .ic svg {
        display: block;
        width: 100%;
      }
      .now {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 14px;
        border-radius: 14px;
      }
      .now .ic {
        width: 72px;
      }
      .now .t {
        display: grid;
        flex: 1 0 130px;
      }
      .now .big {
        font-size: 36px;
      }
      .facts {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 16px;
      }
      .facts span {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .facts ha-icon {
        --mdc-icon-size: 18px;
      }
      .hours {
        display: flex;
        gap: 4px;
        padding: 10px 8px;
        overflow-x: auto;
        overscroll-behavior-x: contain;
        scrollbar-width: none;
        scroll-snap-type: x proximity;
      }
      .hours > div {
        flex: 0 0 58px;
        display: grid;
        justify-items: center;
        align-content: start;
        gap: 2px;
        scroll-snap-align: start;
      }
      .hours .soft {
        font-size: 13px;
      }
      .hours .ic {
        width: 34px;
      }
      .rain {
        color: var(--ir-cool);
        font-size: 12.5px;
        min-height: 17px;
        white-space: nowrap;
      }
      .days {
        display: grid;
      }
      .days > div {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 40px;
      }
      .days > div + div {
        border-top: 1px solid var(--ir-track);
      }
      .d {
        width: 48px;
        font-weight: 500;
      }
      .days .ic {
        width: 30px;
      }
      .days .rain {
        width: 52px;
      }
      .days small.soft {
        width: 26px;
      }
      .lo,
      .days b {
        width: 34px;
        text-align: end;
      }
      .days b {
        font-weight: 600;
      }
      .bar {
        position: relative;
        flex: 1;
        height: 6px;
        border-radius: 3px;
        background: var(--ir-track);
      }
      .bar i {
        position: absolute;
        inset: 0;
        min-width: 6px;
        border-radius: 3px;
      }
    `,
  ];
}
