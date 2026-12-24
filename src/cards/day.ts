import { css, html, nothing, svg } from "lit";
import { tappable } from "../core/actions";
import {
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { ENERGY } from "../core/colors";
import {
  formatDay,
  formatHour,
  formatNumber,
  formatPower,
  formatTime,
  unitFactor,
} from "../core/format";
import { isUnavailable, type Hass } from "../core/ha";
import { LoadingCard, barCss, factsCss, segments, type Fact } from "../core/loading";
import { shell } from "../core/looks";
import { choice, colour, entity, flag, list, number, text, type Options } from "../core/options";
import { pairsOf } from "../core/pairs";
import { line, ticks, timeTicks, under, valueAt, type Value } from "../core/plot";
import { hasStatistics, loadStates, loadStatistics, type Point, type Span } from "../core/series";
import { steps } from "../core/wind";
import { watts } from "./flow";

export const DAYS = { today: "Today", "24h": "24 h", yesterday: "Yesterday" } as const;
export type DayName = keyof typeof DAYS;

interface Price {
  from: string;
  price: number;
  color?: string;
}

interface Config extends BaseConfig {
  solar?: string | string[];
  home?: string;
  grid?: string;
  grid_export?: string;
  invert_grid: boolean;
  battery_level?: string;
  forecast?: string;
  forecast_attribute?: string;
  prices?: Price[];
  price?: string;
  price_attribute?: string;
  price_unit: string;
  range: DayName;
  ranges: DayName[];
  range_buttons: boolean;
  summary: boolean;
  values: boolean;
  axis: boolean;
  solar_color: string;
  home_color: string;
  grid_color: string;
  import_color: string;
  battery_color: string;
  height: number;
}

const STEP = 5 * 60_000;
const HOUR = 3600_000;

const priceOptions: Options = [
  text("from", "From (such as 08:00)", { required: true }),
  number("price", "Price", -1000, 10000, { step: 0.01, required: true }),
  colour(),
];

export function daySpan(name: DayName, now = Date.now()): Span {
  if (name === "24h") {
    const end = Math.ceil(now / STEP) * STEP;
    return { start: end - 24 * HOUR, end: now, until: end };
  }
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (name === "yesterday") d.setDate(d.getDate() - 1);
  const start = d.getTime();
  const until = d.setDate(d.getDate() + 1);
  return { start, end: Math.min(now, until), until };
}

export interface Band {
  start: number;
  end: number;
  price: number;
  color?: string;
}

/** Prices that are the same every day, as bands within a time. */
export function dailyBands(prices: readonly Price[], start: number, until: number): Band[] {
  const own = prices
    .map((p) => {
      const [, h, m] = /^(\d{1,2})[:.]?(\d\d)?/.exec(String(p.from ?? "").trim()) ?? [];
      return { ...p, h: Number(h), m: Number(m ?? 0), price: Number(p.price) };
    })
    .filter((p) => p.h >= 0 && p.h <= 24 && Number.isFinite(p.price));
  if (!own.length) return [];
  const points: { t: number; price: number; color?: string }[] = [];
  const d = new Date(start);
  d.setHours(0, 0, 0, 0);
  // The day before too, because its last price goes on after midnight.
  for (d.setDate(d.getDate() - 1); d.getTime() < until; d.setDate(d.getDate() + 1))
    for (const p of own)
      points.push({ t: new Date(d).setHours(p.h, p.m), price: p.price, color: p.color });
  return bandsOf(points, start, until);
}

/** Each price until the next one; equal neighbours become one band. */
export function bandsOf(
  points: { t: number; price: number; color?: string }[],
  start: number,
  until: number,
): Band[] {
  const all = [...points].sort((a, b) => a.t - b.t);
  const out: Band[] = [];
  all.forEach((p, i) => {
    const from = Math.max(p.t, start);
    // The last of a list has no end of its own; it lasts as long as the one before it.
    const end = Math.min(all[i + 1]?.t ?? p.t + (i ? p.t - all[i - 1].t : HOUR), until);
    if (end <= from) return;
    const last = out[out.length - 1];
    if (last && last.price === p.price && last.color === p.color && last.end === from)
      last.end = end;
    else out.push({ start: from, end, price: p.price, color: p.color });
  });
  return out;
}

/** Energy in kWh of power in watts, of the part above zero (or below, with sign -1). */
export const energyOf = (rows: readonly Value[], sign = 1): number =>
  rows.reduce<number>((t, v) => t + Math.max(0, (v ?? 0) * sign), 0) * (STEP / HOUR / 1000);

interface Drawn {
  span: Span;
  solar: Value[];
  home: Value[];
  grid: Value[];
  level: Value[];
}

function sensors(hass?: Hass): Record<string, unknown> {
  const find = (kind: string, yes: RegExp): string | undefined =>
    Object.values(hass?.states ?? {}).find(
      (e) => e.attributes.device_class === kind && yes.test(e.entity_id),
    )?.entity_id;
  const out = {
    solar: find("power", /solar|pv/),
    home: find("power", /home|house|load/),
    grid: find("power", /grid/),
    battery_level: find("battery", /home|house|plant|powerwall|soc/),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

export class IridiaDay extends LoadingCard<Config> {
  static info: CardInfo = {
    type: "iridia-day",
    name: "Iridia Power Day",
    description: "The power of your day with prices, battery and the sun that is still to come.",
    options: [
      ...headOptions,
      entity("solar", "Solar", ["sensor"], {
        selector: { entity: { multiple: true, filter: [{ domain: ["sensor"] }] } },
      }),
      entity("home", "House", ["sensor"]),
      entity("grid", "Grid", ["sensor"], {
        help: "One sensor, above zero while you take power. If you have two, this is the one for import.",
      }),
      entity("grid_export", "Grid, export", ["sensor"], {
        help: "Only if it is a sensor of its own.",
      }),
      {
        ...flag("invert_grid", "Grid is above zero while you give power", false),
        section: undefined,
      },
      entity("battery_level", "Battery level", ["sensor"]),
      entity("forecast", "Solar forecast", ["sensor"], {
        help: "A sensor with a list of times and kW in an attribute, such as Solcast's. Shown for the rest of the day.",
      }),
      text("forecast_attribute", "Forecast: attribute", {
        help: "Empty: the first list of times that is found.",
      }),
      list("prices", "Prices, the same every day", priceOptions, "from", { subtitle: "price" }),
      entity("price", "Prices from a sensor", ["sensor"], {
        help: "A sensor with a list of times and prices in an attribute. Used when the list above is empty.",
      }),
      text("price_attribute", "Prices: attribute", {
        help: "Empty: the first lists of times that are found.",
      }),
      text("price_unit", "Unit behind a price", { default: "c" }),
      choice(
        "range",
        "Time shown first",
        Object.entries(DAYS).map(([k, v]) => [k, v] as const),
        "today",
      ),
      {
        name: "ranges",
        label: "Times to choose from",
        selector: {
          select: {
            multiple: true,
            mode: "list",
            options: Object.entries(DAYS).map(([value, label]) => ({ value, label })),
          },
        },
        default: ["today", "24h", "yesterday"],
        when: (c) => c.range_buttons !== false,
      },
      flag("range_buttons", "Time buttons", true),
      flag("summary", "Line with the price now and next", true),
      flag("values", "Numbers", true),
      flag("axis", "Times and kW", true),
      ...commonOptions,
      { ...colour("solar_color", "Solar"), section: "look", default: ENERGY.solar },
      { ...colour("home_color", "House"), section: "look", default: ENERGY.home },
      { ...colour("import_color", "Grid, taking"), section: "look", default: "orange" },
      { ...colour("grid_color", "Grid, giving"), section: "look", default: ENERGY.grid },
      { ...colour("battery_color", "Battery"), section: "look", default: ENERGY.battery },
      number("height", "Least height of the graph", 80, 800, {
        unit: "px",
        section: "look",
        default: 170,
      }),
      ...tapOptions,
    ],
    stub: (hass) => ({ title: "Power today", ...sensors(hass) }),
    grid: { columns: 12, rows: "auto", min_columns: 4 },
  };

  static properties = {
    ...LoadingCard.properties,
    range: { state: true },
    drawn: { state: true },
  };

  private range!: DayName;
  private drawn?: Drawn;

  protected configured(): void {
    if (!this.range || !this.config.ranges.includes(this.range)) this.range = this.config.range;
  }

  private get solar(): string[] {
    const s = this.config.solar;
    return s ? [s].flat() : [];
  }

  protected watched(): (string | undefined)[] {
    const c = this.config;
    return [...this.solar, c.home, c.grid, c.grid_export, c.battery_level, c.forecast, c.price];
  }

  protected defaultIcon(): string {
    return "mdi:chart-bell-curve-cumulative";
  }

  protected wanted(): string {
    const c = this.config;
    // The date is part of it, so a new day starts with an empty graph at midnight.
    const day = new Date().toDateString();
    return [
      this.range,
      day,
      this.solar,
      c.home,
      c.grid,
      c.grid_export,
      c.battery_level,
      c.invert_grid,
    ].join("|");
  }

  protected async fetch(): Promise<() => void> {
    const hass = this.hass!;
    const c = this.config;
    const span = daySpan(this.range);
    const read = async (id: string | undefined, to: string): Promise<Value[]> => {
      if (!id || !hass.states[id]) return [];
      const kept = hasStatistics(hass, id)
        ? (await loadStatistics(hass, [{ entity: id, meter: false }], span, "5minute"))[0]
        : [];
      const raw: Point[] = kept.length ? kept : (await loadStates(hass, [{ entity: id }], span))[0];
      const each = unitFactor(hass.states[id].attributes.unit_of_measurement, to);
      return steps(raw, span.start, span.end, STEP, "mean", !kept.length).map((v) =>
        v === undefined ? v : v * each,
      );
    };
    const sum = (rows: Value[][], signs: number[]): Value[] =>
      Array.from({ length: Math.max(0, ...rows.map((r) => r.length)) }, (_, i) =>
        rows.every((r) => r[i] === undefined)
          ? undefined
          : rows.reduce((t, r, k) => t + (r[i] ?? 0) * signs[k], 0),
      );
    const [solar, home, grid, level] = await Promise.all([
      Promise.all(this.solar.map((id) => read(id, "W"))),
      read(c.home, "W"),
      Promise.all([read(c.grid, "W"), read(c.grid_export, "W")]),
      read(c.battery_level, "%"),
    ]);
    return () => {
      this.drawn = {
        span,
        home,
        level,
        solar: sum(
          solar,
          solar.map(() => 1),
        ),
        grid: sum(grid, [c.invert_grid ? -1 : 1, -1]),
      };
    };
  }

  protected extra(): unknown {
    const c = this.config;
    const all = c.ranges.filter((r) => r in DAYS);
    return c.range_buttons && all.length > 1
      ? segments(
          "Time shown",
          all.map((r) => [r, DAYS[r]] as const),
          this.range,
          (r) => (this.range = r),
        )
      : nothing;
  }

  private bands(start: number, until: number): Band[] {
    const c = this.config;
    if (c.prices?.length) return dailyBands(c.prices, start, until);
    if (!c.price) return [];
    const points = pairsOf(this.hass?.states[c.price], c.price_attribute);
    return bandsOf(
      points.map(([t, price]) => ({ t, price })),
      start,
      until,
    );
  }

  private price(n: number): string {
    const own = Number.isInteger(n) ? 0 : Math.abs(n) >= 5 ? 1 : 2;
    return `${formatNumber(this.hass, n, own)}${this.config.price_unit}`;
  }

  /** Power now, in watts. */
  private now(): Record<"solar" | "home" | "grid" | "level", Value> {
    const c = this.config;
    const h = this.hass;
    const sun = this.solar.flatMap((id) => watts(h, id) ?? []);
    const grid = watts(h, c.grid);
    const sold = watts(h, c.grid_export);
    const level = c.battery_level ? h?.states[c.battery_level] : undefined;
    return {
      solar: sun.length ? sun.reduce((a, b) => a + b, 0) : undefined,
      home: watts(h, c.home),
      grid:
        grid === undefined && sold === undefined
          ? undefined
          : (grid ?? 0) * (c.invert_grid ? -1 : 1) - (sold ?? 0),
      level: isUnavailable(level) ? undefined : Number(level!.state),
    };
  }

  protected body(): unknown {
    const c = this.config;
    const { drawn } = this;
    if (!this.solar.length && !c.home && !c.grid) return this.note("Choose your power sensors.");
    const span = drawn?.span ?? daySpan(this.range);
    const long = span.until - span.start;
    const at = this.at === undefined || !drawn ? undefined : span.start + this.at * long;
    const past = at !== undefined && at <= span.end;
    const i = at === undefined ? 0 : (at - span.start) / STEP;
    const live = this.now();
    // What the numbers above say: now, or the place that is pointed at.
    const shown = past
      ? {
          solar: valueAt(drawn!.solar, i),
          home: valueAt(drawn!.home, i),
          grid: valueAt(drawn!.grid, i),
          level: valueAt(drawn!.level, i),
        }
      : live;
    const bands = this.bands(span.start, span.until);
    const { move, leave } = this.follows(".cursor");
    return html`
      ${c.summary ? html`<p class="sum">${this.summary(bands, span, at)}</p>` : nothing}
      ${
        !c.values
          ? nothing
          : this.range === "yesterday" && !past
            ? this.totals(drawn)
            : this.facts(shown)
      }
      <div
        class="plots ${c.axis ? "" : "bare"}"
        @pointermove=${move}
        @pointerdown=${move}
        @pointerleave=${leave}
        @pointercancel=${leave}
        @pointerup=${(e: PointerEvent) => e.pointerType !== "mouse" && leave()}
      >
        ${this.power(drawn, span)} ${bands.length ? this.strip(bands, span) : nothing}
        ${c.battery_level ? this.battery(drawn, span) : nothing}
        ${c.axis ? this.times(span) : nothing}
        <div class="cursor">
          ${
            this.range === "today"
              ? html`<i
                  class="here"
                  style="left:${(((Date.now() - span.start) / long) * 100).toFixed(2)}%"
                ></i>`
              : nothing
          }
          ${at === undefined ? nothing : html`<i style="left:${(this.at! * 100).toFixed(2)}%"></i>`}
        </div>
      </div>
    `;
  }

  private summary(bands: Band[], span: Span, at?: number): unknown {
    if (this.failed && !this.drawn) return "The history could not be loaded.";
    const band = (t: number) => bands.find((b) => t >= b.start && t < b.end);
    if (at !== undefined) {
      const p = band(at);
      const sun =
        at > span.end && this.config.forecast
          ? this.forecast(span).reduce<Point | undefined>((a, b) => (b[0] <= at ? b : a), undefined)
          : undefined;
      return html`<b>${formatTime(this.hass, at)}</b
        >${p ? `, ${this.price(p.price)}` : ""}${sun ? `, ${formatPower(this.hass, sun[1]).join(" ")} of sun expected` : ""}`;
    }
    if (this.range === "yesterday")
      return html`<b
        >${formatDay(this.hass, span.start, { weekday: "long", day: "numeric", month: "long" })}</b
      >`;
    const now = Date.now();
    // The next price may be after midnight, outside the graph.
    const near = this.bands(now, now + 24 * HOUR);
    if (!near.length || near[0].start > now) return html`<b>${DAYS[this.range]}</b>`;
    const next = near[1];
    return html`<b>${this.price(near[0].price)}</b>
      now${next ? html`, <b>${this.price(next.price)}</b> from ${formatTime(this.hass, next.start)}` : ""}`;
  }

  private facts(v: Record<"solar" | "home" | "grid" | "level", Value>) {
    const c = this.config;
    const power = (n: Value): Pick<Fact, "text" | "unit"> => {
      if (n === undefined) return { text: "–" };
      const [text, unit] = formatPower(this.hass, n);
      return { text, unit };
    };
    const g = v.grid ?? 0;
    const all: Fact[] = [];
    if (this.solar.length)
      all.push({
        label: "Solar",
        ...power(v.solar),
        color: this.color(c.solar_color),
        item: { entity: this.solar[0] },
      });
    if (c.home)
      all.push({
        label: "House",
        ...power(v.home),
        color: this.color(c.home_color),
        item: { entity: c.home },
      });
    if (c.grid)
      all.push({
        label: g >= 50 ? "Importing" : g <= -50 ? "Exporting" : "Grid",
        ...power(v.grid === undefined ? undefined : Math.abs(v.grid)),
        color: this.color(g >= 50 ? c.import_color : c.grid_color),
        item: { entity: c.grid },
      });
    if (c.battery_level)
      all.push({
        label: "Battery",
        text: v.level === undefined ? "–" : formatNumber(this.hass, v.level, 0),
        unit: "%",
        color: this.color(c.battery_color),
        item: { entity: c.battery_level },
      });
    return this.show(all);
  }

  /** A day that is over: how much energy it was. */
  private totals(d?: Drawn) {
    const c = this.config;
    const kwh = (rows: Value[] = [], sign = 1): Pick<Fact, "text" | "unit"> => ({
      text: d ? formatNumber(this.hass, energyOf(rows, sign), 1) : "–",
      unit: "kWh",
    });
    const all: Fact[] = [];
    if (this.solar.length)
      all.push({ label: "Solar", ...kwh(d?.solar), color: this.color(c.solar_color) });
    if (c.home) all.push({ label: "House", ...kwh(d?.home), color: this.color(c.home_color) });
    if (c.grid)
      all.push(
        { label: "Imported", ...kwh(d?.grid), color: this.color(c.import_color) },
        { label: "Exported", ...kwh(d?.grid, -1), color: this.color(c.grid_color) },
      );
    return this.show(all);
  }

  private show(all: Fact[]) {
    return html`<div class="facts">
      ${all.map(
        (f) =>
          html`<button
            style="--c:${f.color}"
            ${this.press(tappable(f.item ?? { tap_action: { action: "none" } }))}
          >
            <span>${f.label}</span><b>${f.text}<small>${f.unit ?? ""}</small></b>
          </button>`,
      )}
    </div>`;
  }

  /** The sun that is still expected, in watts. */
  private forecast(span: Span): Point[] {
    const c = this.config;
    if (!c.forecast || span.until <= Date.now()) return [];
    const all = pairsOf(this.hass?.states[c.forecast], c.forecast_attribute).map(
      ([t, v]): Point => [t, v * 1000],
    );
    const now = Date.now();
    const last = all.filter(([t]) => t <= now).pop();
    const next = all.filter(([t]) => t > now && t <= span.until);
    if (!last || !next.length) return next;
    // Starts exactly now, on the line between the two times around it.
    const k = (now - last[0]) / (next[0][0] - last[0]);
    return [[now, last[1] + (next[0][1] - last[1]) * k], ...next];
  }

  private power(d: Drawn | undefined, span: Span) {
    const c = this.config;
    const long = span.until - span.start;
    const x = (i: number) => ((i * STEP + STEP / 2) / long) * 1000;
    const ahead = this.forecast(span);
    const all = [
      ...(d?.solar ?? []),
      ...(d?.home ?? []),
      ...(d?.grid ?? []),
      ...ahead.map((p) => p[1]),
    ].filter((v) => v !== undefined);
    const high = Math.max(1000, ...all) * 1.04;
    const least = Math.min(0, ...all);
    // A few watts of export are no reason for a part below zero.
    const low = least < -high * 0.02 ? least * 1.08 : -high * 0.015;
    const y = (v: number) => ((high - v) / (high - low)) * 100;
    const zero = y(0).toFixed(2);
    const [sun, home, take, give] = [c.solar_color, c.home_color, c.import_color, c.grid_color].map(
      (v) => this.color(v),
    );
    const dots = ahead.map(
      ([t, v]) => `${(((t - span.start) / long) * 1000).toFixed(1)} ${y(v).toFixed(1)}`,
    );
    const stop = (at: string, color: string, o: number) =>
      svg`<stop offset="${at}%" style="stop-color:${color};stop-opacity:${o}"></stop>`;
    const grid = (id: string, o: number) =>
      svg`<linearGradient id=${id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100">
        ${stop("0", take, o)}${stop(zero, take, o)}${stop(zero, give, o)}${stop("100", give, o)}</linearGradient>`;
    return html`<div class="labels">
        ${
          c.axis
            ? ticks(low, high, 4).map(
                (v) =>
                  html`<em style="top:${y(v).toFixed(2)}%"
                    >${formatNumber(this.hass, Math.abs(v) / 1000, v % 1000 ? 1 : 0)}${v ? "" : " kW"}</em
                  >`,
              )
            : nothing
        }
      </div>
      <div class="plot" style="min-height:${c.height}px">
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          role="img"
          aria-label="Power over the day"
        >
          <defs>
            ${grid("gl", 1)}${grid("gf", 0.24)}
            ${svg`<linearGradient id="sun" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2=${zero}>
              ${stop("0", sun, 0.75)}${stop("100", sun, 0.18)}</linearGradient>`}
          </defs>
          ${ticks(low, high, 4).map(
            (v) =>
              svg`<line class=${v ? "" : "zero"} x1="0" x2="1000" y1=${y(v)} y2=${y(v)}></line>`,
          )}
          <path fill="url(#sun)" d=${under(d?.solar ?? [], x, y, y(0))}></path>
          <path fill="url(#gf)" d=${under(d?.grid ?? [], x, y, y(0))}></path>
          <path class="line" stroke=${sun} d=${line(d?.solar ?? [], x, y)}></path>
          <path class="line" stroke="url(#gl)" d=${line(d?.grid ?? [], x, y)}></path>
          <path class="line" stroke=${home} d=${line(d?.home ?? [], x, y)}></path>
          ${
            dots.length > 1
              ? svg`<path d="M${dots[0].split(" ")[0]} ${zero}L${dots.join("L")}L${dots[dots.length - 1].split(" ")[0]} ${zero}Z" fill=${sun} opacity="0.13"></path>
                <path class="line ahead" stroke=${sun} d="M${dots.join("L")}"></path>`
              : nothing
          }
        </svg>
      </div>`;
  }

  /** The prices as one bar: cool is cheap, warm is dear. */
  private strip(bands: Band[], span: Span) {
    const all = bands.map((b) => b.price);
    const low = Math.min(...all);
    const range = Math.max(...all) - low;
    const long = span.until - span.start;
    const [cool, mild, warm] = ["indigo", "amber", "red"].map((v) => this.color(v));
    const now = Date.now();
    return html`<div class="labels"></div>
      <div class="strip">
        ${bands.map((b) => {
          const k = range ? (b.price - low) / range : 0.5;
          const own = b.color
            ? this.color(b.color)
            : k < 0.5
              ? `color-mix(in oklab, ${mild} ${Math.round(k * 200)}%, ${cool})`
              : `color-mix(in oklab, ${warm} ${Math.round(k * 200 - 100)}%, ${mild})`;
          const wide = (b.end - b.start) / long;
          const on = now >= b.start && now < b.end;
          return html`<span
            class="${on ? "on" : ""} ${wide < 0.05 ? "thin" : ""}"
            title="${formatTime(this.hass, b.start)} – ${formatTime(this.hass, b.end)}: ${this.price(b.price)}"
            style="--c:${own};left:${(((b.start - span.start) / long) * 100).toFixed(3)}%;width:${(wide * 100).toFixed(3)}%"
            >${wide > 0.065 ? this.price(b.price) : ""}</span
          >`;
        })}
      </div>`;
  }

  private battery(d: Drawn | undefined, span: Span) {
    const long = span.until - span.start;
    const x = (i: number) => ((i * STEP + STEP / 2) / long) * 1000;
    const y = (v: number) => 97 - v * 0.94;
    const own = this.color(this.config.battery_color);
    const level = d?.level ?? [];
    return html`<div class="labels">
        ${this.config.axis ? html`<em style="top:8px">100%</em><em style="top:calc(100% - 7px)">0</em>` : nothing}
      </div>
      <div class="plot level">
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          role="img"
          aria-label="Battery level over the day"
        >
          <line x1="0" x2="1000" y1="50" y2="50"></line>
          <path fill=${own} opacity="0.26" d=${under(level, x, y, 100)}></path>
          <path class="line" stroke=${own} d=${line(level, x, y)}></path>
        </svg>
      </div>`;
  }

  private times(span: Span) {
    const long = span.until - span.start;
    return html`<div class="labels"></div>
      <div class="times">
        ${timeTicks(span.start, span.until, 6).map(({ t }) => {
          const left = ((t - span.start) / long) * 100;
          const side = left < 4 ? "first" : left > 96 ? "last" : "";
          return html`<span class=${side} style="left:${left.toFixed(2)}%"
            >${formatHour(this.hass, t)}</span
          >`;
        })}
      </div>`;
  }

  getCardSize(): number {
    return 7;
  }

  static styles = [
    shell,
    barCss,
    factsCss,
    css`
      .plots {
        flex: 1;
        position: relative;
        display: grid;
        grid-template-columns: auto 1fr;
        grid-template-rows: 1fr;
        grid-auto-rows: auto;
        gap: 7px 8px;
        margin-inline-start: -4px;
        touch-action: pan-y;
      }
      .plots.bare {
        column-gap: 0;
        margin: 0;
      }
      .labels {
        position: relative;
        width: 32px;
        font-size: 12px;
        line-height: 1;
        color: var(--ir-soft);
      }
      .bare .labels {
        width: 0;
      }
      .labels em {
        position: absolute;
        inset-inline-end: 0;
        transform: translateY(-50%);
        font-style: normal;
        white-space: nowrap;
      }
      .plot {
        position: relative;
      }
      svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        overflow: visible;
      }
      path,
      line {
        vector-effect: non-scaling-stroke;
      }
      line {
        stroke: color-mix(in srgb, var(--ir-ink) 9%, transparent);
      }
      .zero {
        stroke: color-mix(in srgb, var(--ir-ink) 40%, transparent);
      }
      .line {
        fill: none;
        stroke-width: 2;
        stroke-linejoin: round;
        stroke-linecap: round;
      }
      .ahead {
        stroke-dasharray: 2 6;
      }
      .strip {
        position: relative;
        height: 22px;
      }
      .strip span {
        position: absolute;
        inset-block: 0;
        display: grid;
        place-items: center;
        border-radius: 6px;
        border: 1px solid color-mix(in srgb, var(--c) 55%, transparent);
        background: color-mix(in srgb, var(--c) 24%, transparent);
        background-clip: padding-box;
        font-size: 12px;
        font-weight: 600;
        line-height: 1;
        white-space: nowrap;
        overflow: hidden;
      }
      .strip .thin {
        border-radius: 3px;
      }
      .strip .on {
        background: color-mix(in srgb, var(--c) 52%, transparent);
        border-color: var(--c);
      }
      .level {
        height: 56px;
      }
      .times {
        position: relative;
        height: 15px;
        font-size: 12px;
        line-height: 1.2;
        color: var(--ir-soft);
      }
      .times span {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
      }
      .times .first {
        transform: none;
      }
      .times .last {
        transform: translateX(-100%);
      }
      .cursor {
        position: absolute;
        inset-block: 0 22px;
        inset-inline: 40px 0;
        pointer-events: none;
      }
      .bare .cursor {
        inset: 0;
      }
      .cursor i {
        position: absolute;
        inset-block: 0;
        width: 1.5px;
        margin-inline-start: -0.75px;
        background: var(--ir-ink);
        opacity: 0.75;
      }
      .cursor .here {
        opacity: 0.35;
      }
      @container (max-width: 420px) {
        .times span:nth-child(even) {
          display: none;
        }
      }
    `,
  ];
}
