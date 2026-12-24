import { css, html, nothing, svg } from "lit";
import { tappable, type Tappable } from "../core/actions";
import {
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { formatDay, formatHour, formatNumber, formatTime, readValue } from "../core/format";
import { nameOf, pick } from "../core/ha";
import { LoadingCard, barCss, rangeOptions } from "../core/loading";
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
import { extent, line, timeTicks, under, valueAt, type Value } from "../core/plot";
import {
  RANGES,
  hasStatistics,
  loadStates,
  loadStatistics,
  spanOf,
  type Range,
  type Span,
} from "../core/series";
import { iconOf } from "../core/tone";
import { steps } from "../core/wind";

interface Row extends Tappable {
  entity: string;
  name?: string;
  icon?: string;
  color?: string;
}

interface Config extends BaseConfig {
  entities: (string | Row)[];
  range: Range;
  ranges: Range[];
  range_buttons: boolean;
  low?: number;
  high?: number;
  low_color: string;
  high_color: string;
  color: string;
  sort: "list" | "high" | "low";
  summary: boolean;
  icons: boolean;
  lowest: boolean;
  average: boolean;
  axis: boolean;
  decimals?: number;
}

interface Drawn {
  span: Span;
  rows: Value[][];
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** One value per step: fine enough for the width of a row, coarse enough to stay quick. */
const stepOf = (ms: number): number =>
  ms <= DAY
    ? 5 * MIN
    : ms <= 7 * DAY
      ? HOUR
      : ms <= 30 * DAY
        ? 3 * HOUR
        : ms <= 90 * DAY
          ? 12 * HOUR
          : DAY;

const rowOptions: Options = [
  entity("entity", "Entity", ["sensor", "number", "input_number"], { required: true }),
  text("name", "Name"),
  icon(),
  colour(),
  action("tap_action", "Tap"),
];

/** Where the order of the rows, and what stands out, comes from. */
export function ranked(now: readonly Value[], sort: Config["sort"]): number[] {
  const all = now.map((_, i) => i);
  if (sort === "list") return all;
  const sign = sort === "high" ? -1 : 1;
  return all.sort((a, b) => {
    const [x, y] = [now[a], now[b]];
    if (x === undefined || y === undefined)
      return Number(x === undefined) - Number(y === undefined);
    return sign * (x - y) || a - b;
  });
}

export class IridiaCompare extends LoadingCard<Config> {
  static info: CardInfo = {
    type: "iridia-compare",
    name: "Iridia Compare",
    description: "Rooms or other sensors under each other, on one scale, each with its own graph.",
    options: [
      ...headOptions,
      list("entities", "Rows", rowOptions, "entity", { subtitle: "name" }),
      ...rangeOptions("24h", ["24h", "7d", "30d"]),
      number("low", "Too low below", -1000, 100000, {
        step: 0.1,
        help: "Values under this get the colour for low.",
      }),
      number("high", "Too high above", -1000, 100000, {
        step: 0.1,
        help: "Values over this get the colour for high.",
      }),
      choice(
        "sort",
        "Order",
        [
          ["list", "As in the list"],
          ["high", "Highest first"],
          ["low", "Lowest first"],
        ],
        "list",
      ),
      number("decimals", "Decimals", 0, 3),
      flag("range_buttons", "Time buttons", true),
      flag("summary", "Line with the highest and lowest", true),
      flag("icons", "Icons", true),
      flag("lowest", "Lowest and highest of each row", true),
      flag("average", "Average of all rows, as a thin line", true),
      flag("axis", "Times below", true),
      ...commonOptions,
      { ...colour("color", "Colour of the graphs"), section: "look", default: "teal" },
      { ...colour("low_color", "Colour for low"), section: "look", default: "light-blue" },
      { ...colour("high_color", "Colour for high"), section: "look", default: "orange" },
      ...tapOptions,
    ],
    stub: (hass) => ({
      title: "Temperature",
      entities: pick(hass, 6, (e) => e.attributes.device_class === "temperature"),
    }),
    suggest: (hass, id) => {
      const kind = hass.states[id]?.attributes.device_class;
      return id.startsWith("sensor.") && (kind === "temperature" || kind === "humidity")
        ? { title: kind === "humidity" ? "Humidity" : "Temperature", entities: [id] }
        : null;
    },
    grid: { columns: 12, rows: "auto", min_columns: 4 },
  };

  static properties = {
    ...LoadingCard.properties,
    range: { state: true },
    drawn: { state: true },
  };

  private range!: Range;
  private drawn?: Drawn;
  private rows: Row[] = [];

  protected configured(): void {
    this.rows = items<Row>(this.config.entities).filter((r) => r.entity);
    if (!this.range || !this.config.ranges.includes(this.range)) this.range = this.config.range;
  }

  protected watched(): string[] {
    return this.rows.map((r) => r.entity);
  }

  protected defaultIcon(): string {
    const kind = this.hass?.states[this.rows[0]?.entity]?.attributes.device_class;
    return kind === "humidity"
      ? "mdi:water-percent"
      : kind === "temperature"
        ? "mdi:thermometer"
        : "mdi:chart-line";
  }

  protected wanted(): string {
    return [this.range, ...this.watched()].join();
  }

  protected async fetch(): Promise<() => void> {
    const hass = this.hass!;
    const { ms } = RANGES[this.range];
    const step = stepOf(ms);
    const now = spanOf(this.range);
    // Midnights and hours here, not in Greenwich.
    const start = new Date(now.start);
    if (step < HOUR) start.setMinutes(Math.floor(start.getMinutes() / 5) * 5, 0, 0);
    else start.setHours(step >= DAY ? 0 : start.getHours(), 0, 0, 0);
    const span = { ...now, start: start.getTime() };
    const period = step < HOUR ? "5minute" : step < DAY ? "hour" : "day";
    const rows = await Promise.all(
      this.rows.map(async ({ entity: id }) => {
        if (!hass.states[id]) return [];
        const kept = hasStatistics(hass, id)
          ? (await loadStatistics(hass, [{ entity: id, meter: false }], span, period))[0]
          : [];
        const raw = kept.length ? kept : (await loadStates(hass, [{ entity: id }], span))[0];
        return steps(raw, span.start, span.end, step, "mean", !kept.length);
      }),
    );
    return () => {
      this.drawn = { span, rows };
    };
  }

  protected extra(): unknown {
    const c = this.config;
    return c.range_buttons ? this.ranges(this.range, c.ranges, (r) => (this.range = r)) : nothing;
  }

  private show(row: Row, n: Value): string {
    if (n === undefined) return "–";
    // As many decimals as the sensor itself has, up to one, so a row reads evenly.
    const own = /\.\d/.test(this.hass?.states[row.entity]?.state ?? "") && Math.abs(n) < 100;
    return formatNumber(this.hass, n, this.config.decimals ?? (own ? 1 : 0));
  }

  private unit(row?: Row): string {
    return row ? String(this.hass?.states[row.entity]?.attributes.unit_of_measurement ?? "") : "";
  }

  private name(row: Row): string {
    return row.name ?? nameOf(this.hass, row.entity);
  }

  /** The colour of a value, when it is outside the limits. */
  private alarm(n: Value): string | undefined {
    const { low, high, low_color, high_color } = this.config;
    if (n === undefined) return undefined;
    if (high !== undefined && n > high) return this.color(high_color);
    if (low !== undefined && n < low) return this.color(low_color);
    return undefined;
  }

  protected body(): unknown {
    const c = this.config;
    const { rows, drawn } = this;
    if (!rows.length) return this.note("Choose the sensors to compare.");
    const now = rows.map((r) => readValue(this.hass, r.entity).num);
    const values = rows.map((_, i) => drawn?.rows[i] ?? []);
    const long = Math.max(1, ...values.map((v) => v.length));
    const reach = drawn ? (drawn.span.until - drawn.span.start) / stepOf(RANGES[this.range].ms) : 1;
    const x = (i: number) => (i / Math.max(1, reach - 1)) * 1000;
    const at = this.at === undefined || !drawn ? undefined : this.at * Math.max(1, reach - 1);
    const past = at !== undefined && at < long ? at : undefined;
    const shown = rows.map((_, i) => (past === undefined ? now[i] : valueAt(values[i], past)));
    const scale = extent([...values, now], 0.08);
    const y = (v: number) =>
      scale ? 100 - ((v - scale.low) / (scale.high - scale.low)) * 100 : 50;
    const mean =
      c.average && rows.length > 2
        ? line(
            Array.from({ length: long }, (_, i) => {
              const v = values.map((r) => r[i]).filter((n) => n !== undefined);
              return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
            }),
            x,
            y,
          )
        : "";
    const { move, leave } = this.follows(".cursor");
    return html`
      ${c.summary ? html`<p class="sum">${this.summary(shown, past)}</p>` : nothing}
      <div
        class="rows ${c.lowest ? "" : "short"}"
        style="--n:${rows.length}"
        @pointermove=${move}
        @pointerdown=${move}
        @pointerleave=${leave}
        @pointercancel=${leave}
        @pointerup=${(e: PointerEvent) => e.pointerType !== "mouse" && leave()}
      >
        ${ranked(now, c.sort).map((i, place) => {
          const row = rows[i];
          const seen = [...values[i], now[i]].filter((n) => n !== undefined);
          const own = this.color(row.color ?? c.color);
          const ic = row.icon ?? iconOf(this.hass, row.entity);
          const hot = this.alarm(shown[i]);
          return html`<button
            class="row"
            style="grid-row:${place + 1}"
            title=${this.name(row)}
            ${this.press(tappable(row))}
          >
            <span class="name">
              ${c.icons ? html`<ha-icon .icon=${ic}></ha-icon>` : nothing}
              <span class="one">${this.name(row)}</span>
            </span>
            <span class="plot">
              <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                ${this.bands(i, own, y)}
                ${mean ? svg`<path class="mean" d=${mean}></path>` : nothing}
                <path class="fill" fill="url(#g${i})" d=${under(values[i], x, y, 100)}></path>
                <path class="line" stroke="url(#g${i})" d=${line(values[i], x, y)}></path>
              </svg>
            </span>
            ${
              c.lowest
                ? html`<span class="reach num"
                    >${seen.length ? html`${this.show(row, Math.min(...seen))} – ${this.show(row, Math.max(...seen))}` : nothing}</span
                  >`
                : nothing
            }
            <span
              class="now num"
              style=${hot ? `color:color-mix(in srgb, ${hot} 78%, var(--ir-ink))` : ""}
              >${this.show(row, shown[i])}<small>${this.unit(row)}</small></span
            >
          </button>`;
        })}
        <div class="cursor">
          ${past === undefined ? nothing : html`<i style="left:${(x(past) / 10).toFixed(2)}%"></i>`}
        </div>
        ${c.axis && drawn ? this.axis(drawn.span) : nothing}
      </div>
    `;
  }

  /** One colour, or three when there are limits, with hard edges at the limits. */
  private bands(i: number, own: string, y: (v: number) => number) {
    const { low, high, low_color, high_color } = this.config;
    const cut = (v: number) => Math.min(100, Math.max(0, y(v))).toFixed(1);
    const stop = (at: string, c: string) =>
      svg`<stop offset="${at}%" style="stop-color:${c}"></stop>`;
    const up = high === undefined ? "0" : cut(high);
    const down = low === undefined ? "100" : cut(low);
    const top = this.color(high_color);
    const base = this.color(low_color);
    return svg`<defs><linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100">
      ${high === undefined ? nothing : [stop("0", top), stop(up, top)]}
      ${stop(up, own)}${stop(down, own)}
      ${low === undefined ? nothing : [stop(down, base), stop("100", base)]}
    </linearGradient></defs>`;
  }

  private summary(shown: Value[], past?: number): unknown {
    const { rows, drawn } = this;
    if (this.failed && !drawn) return "The history could not be loaded.";
    if (past !== undefined && drawn) {
      const t = drawn.span.start + past * stepOf(RANGES[this.range].ms);
      const day = formatDay(this.hass, t);
      return html`<b
        >${RANGES[this.range].ms > DAY ? `${day}, ` : ""}${formatTime(this.hass, t)}</b
      >`;
    }
    const order = ranked(shown, "high").filter((i) => shown[i] !== undefined);
    if (order.length < 2) return "\u00a0";
    const [a, b] = [order[0], order[order.length - 1]];
    if (shown[a] === shown[b]) return "All the same";
    const heat = this.hass?.states[rows[a].entity]?.attributes.device_class === "temperature";
    const say = (word: string, i: number) =>
      html`${word}
        <b>${this.name(rows[i])}</b>
        ${this.show(rows[i], shown[i])}${this.unit(rows[i]).replace("°C", "°").replace("°F", "°")}`;
    return html`${say(heat ? "Warmest" : "Highest", a)}, ${say(heat ? "coolest" : "lowest", b)}`;
  }

  private axis({ start, until }: Span): unknown {
    const all = timeTicks(start, until, 5);
    return html`<div class="axis">
      ${all.map(({ t, day }) => {
        const left = ((t - start) / (until - start)) * 100;
        // A label at the very edge would be cut off.
        return left < 5 || left > 95
          ? nothing
          : html`<span style="left:${left.toFixed(2)}%"
              >${day ? formatDay(this.hass, t, { day: "numeric", month: "short" }) : formatHour(this.hass, t)}</span
            >`;
      })}
    </div>`;
  }

  getCardSize(): number {
    return 2 + Math.ceil(this.rows.length * 0.7);
  }

  static styles = [
    shell,
    barCss,
    css`
      .rows {
        flex: 1;
        display: grid;
        grid-template-columns: fit-content(36%) minmax(60px, 1fr) auto auto;
        grid-template-rows: repeat(var(--n), minmax(34px, 1fr));
        column-gap: 14px;
        margin: 0 -8px;
        touch-action: pan-y;
      }
      .rows.short {
        grid-template-columns: fit-content(36%) minmax(60px, 1fr) auto;
      }
      .row {
        grid-column: 1 / -1;
        display: grid;
        grid-template-columns: subgrid;
        align-items: center;
        padding: 0 8px;
        border-radius: 12px;
        touch-action: pan-y;
        border-top: 1px solid color-mix(in srgb, var(--ir-ink) 7%, transparent);
        border-radius: 0;
      }
      .row:first-child {
        border-top-color: transparent;
      }
      @media (hover: hover) {
        .row:hover {
          background: color-mix(in srgb, var(--ir-ink) 5%, transparent);
        }
      }
      .name {
        display: flex;
        align-items: center;
        gap: 9px;
      }
      .name ha-icon {
        --mdc-icon-size: 19px;
        color: var(--ir-soft);
      }
      /* The graph fills its row and never sets the height of it. */
      .plot {
        position: relative;
        height: 100%;
      }
      svg {
        position: absolute;
        inset: 3px 0;
        width: 100%;
        height: calc(100% - 6px);
        overflow: visible;
      }
      path {
        vector-effect: non-scaling-stroke;
      }
      .line {
        fill: none;
        stroke-width: 2;
        stroke-linejoin: round;
        stroke-linecap: round;
      }
      .fill {
        opacity: 0.2;
      }
      .mean {
        fill: none;
        stroke: var(--ir-ink);
        stroke-width: 1;
        stroke-dasharray: 2 4;
        opacity: 0.4;
      }
      .reach {
        color: var(--ir-soft);
        font-size: 13px;
        text-align: end;
        white-space: nowrap;
      }
      .now {
        font-size: 19px;
        font-weight: 600;
        text-align: end;
        white-space: nowrap;
      }
      .now small {
        margin-inline-start: 2px;
        font-size: 12px;
        font-weight: 500;
        color: var(--ir-soft);
      }
      .cursor {
        position: relative;
        grid-column: 2;
        grid-row: 1 / span var(--n);
        pointer-events: none;
      }
      .cursor i {
        position: absolute;
        inset-block: 0;
        width: 1.5px;
        margin-inline-start: -0.75px;
        background: var(--ir-ink);
        opacity: 0.7;
      }
      .axis {
        position: relative;
        grid-column: 2;
        grid-row: calc(var(--n) + 1);
        height: 18px;
        font-size: 12px;
        color: var(--ir-soft);
      }
      .axis span {
        position: absolute;
        bottom: -2px;
        transform: translateX(-50%);
        white-space: nowrap;
      }
      @container (min-width: 700px) {
        .rows {
          grid-template-rows: repeat(var(--n), minmax(46px, 1fr));
        }
      }
      @container (max-width: 480px) {
        .rows {
          column-gap: 10px;
        }
        .name {
          font-size: 14px;
          gap: 7px;
        }
        .reach {
          font-size: 12px;
        }
        .axis span:nth-child(even) {
          display: none;
        }
        .now {
          font-size: 17px;
        }
      }
      @container (max-width: 400px) {
        .name ha-icon {
          display: none;
        }
      }
    `,
  ];
}
