import { css, html, nothing, svg, type PropertyValues } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { formatNumber, readValue } from "../core/format";
import type { Hass, HassEntity } from "../core/ha";
import { shell } from "../core/looks";
import { choice, colour, entity, flag, list, number, type Options } from "../core/options";
import {
  RANGES,
  loadStates,
  loadStatistics,
  spanOf,
  type Point,
  type Range,
  type Span,
} from "../core/series";
import {
  limitsFor,
  mostly,
  nameOfDirection,
  nearest,
  petal,
  roseOf,
  steps,
  trail,
  type Rose,
  type Sample,
} from "../core/wind";

interface Level {
  from: number;
  color?: string;
}

interface Config extends BaseConfig {
  direction: string;
  direction_average?: string;
  speed?: string;
  gust?: string;
  range: Range;
  ranges: Range[];
  directions: "16" | "8";
  levels?: Level[];
  calm?: number;
  decimals: number;
  range_buttons: boolean;
  summary: boolean;
  legend: boolean;
  trail: boolean;
  trail_hours: number;
  streaks: boolean;
  size: number;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const RELOAD_MS = 5 * MIN;
/** Teal, violet, pink, orange; a palette can give these names its own values. */
const COLORS = ["water", "home", "car", "light"];

/** Radii in the drawing, which is 320 wide with 0,0 in the middle. */
const HUB = 56;
const OUT = 128;
const TRAIL = [135, 141] as const;
const LETTER = 148;

const SHORT: Partial<Record<Range, string>> = { today: "Today" };
const short = (r: Range): string => SHORT[r] ?? r.replace(/^(\d+)(\w)$/, "$1 $2");

const RANGE_KEYS: Range[] = ["today", "6h", "24h", "3d", "7d", "30d", "90d", "1y"];
const rangeChoices = RANGE_KEYS.map((value) => ({ value, label: RANGES[value].label }));

const levelOptions: Options = [
  number("from", "From", 0, 500, { step: 0.1, required: true }),
  colour(),
];

const unitOf = (e?: HassEntity): string => String(e?.attributes.unit_of_measurement ?? "");
const find = (hass: Hass | undefined, match: (id: string, e: HassEntity) => boolean) =>
  Object.keys(hass?.states ?? {}).find(
    (id) => id.startsWith("sensor.") && match(id, hass!.states[id]),
  );
const isDirection = (e: HassEntity): boolean =>
  e.attributes.device_class === "wind_direction" ||
  e.attributes.state_class === "measurement_angle";
const isWind = (e: HassEntity): boolean => e.attributes.device_class === "wind_speed";

function sensors(hass?: Hass): Record<string, unknown> {
  const out = {
    direction: find(hass, (_, e) => isDirection(e)),
    speed: find(hass, (id, e) => isWind(e) && !/gust|max/.test(id)),
    gust: find(hass, (id, e) => isWind(e) && /gust/.test(id) && !/max/.test(id)),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

export class IridiaWind extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-wind",
    name: "Iridia Wind",
    description: "A live compass with the wind of the last day, week or month behind it.",
    options: [
      ...headOptions,
      entity("direction", "Wind direction", ["sensor"], {
        help: "Needed. In degrees: where the wind comes from.",
      }),
      entity("direction_average", "Averaged wind direction", ["sensor"], {
        help: "Only if your station has one. The written direction and the trail use it, so they are calmer than the arrow.",
      }),
      entity("speed", "Wind speed", ["sensor"]),
      entity("gust", "Gusts", ["sensor"]),
      choice(
        "range",
        "Time shown first",
        rangeChoices.map((r) => [r.value, r.label] as const),
        "24h",
      ),
      {
        name: "ranges",
        label: "Times to choose from",
        selector: { select: { multiple: true, mode: "list", options: rangeChoices } },
        default: ["24h", "7d", "30d"],
        when: (c) => c.range_buttons === true,
      },
      choice(
        "directions",
        "Directions",
        [
          ["16", "16 (N, NNE, NE, …)"],
          ["8", "8 (N, NE, E, …)"],
        ],
        "16",
      ),
      list("levels", "Strengths", levelOptions, "from", {
        subtitle: "color",
        help: "Empty: four that suit the unit of your sensor.",
        fill: (hass, c) => {
          const { limits } = limitsFor(unitOf(hass.states[String(c.speed)]));
          return [0, ...limits].map((from, i) => ({ from, color: COLORS[i] }));
        },
      }),
      number("calm", "Calm below", 0, 100, {
        step: 0.1,
        help: "Weaker wind counts as calm and for no direction. Empty: 1 km/h.",
      }),
      number("decimals", "Decimals", 0, 2, { default: 0 }),
      flag("range_buttons", "Time buttons", true),
      flag("summary", "Line with what it did most", true),
      flag("legend", "Legend", true),
      flag("trail", "Trail", true, "How the direction moved lately, around the edge."),
      number("trail_hours", "Hours in the trail", 1, 12, {
        default: 3,
        section: "show",
        when: (c) => c.trail !== false,
      }),
      flag("streaks", "Moving air", true, "Faint streaks that go with the wind."),
      ...commonOptions,
      number("size", "Largest size", 160, 900, { unit: "px", section: "look", default: 400 }),
      ...tapOptions,
    ],
    stub: (hass) => ({ title: "Wind", ...sensors(hass) }),
    suggest: (hass, id) =>
      id.startsWith("sensor.") && isDirection(hass.states[id])
        ? { title: "Wind", ...sensors(hass), direction: id }
        : null,
    grid: { columns: 6, rows: "auto", min_columns: 3 },
  };

  static properties = {
    ...IridiaCard.properties,
    range: { state: true },
    samples: { state: true },
    past: { state: true },
    failed: { state: true },
    chosen: { state: true },
  };

  private range!: Range;
  private samples?: Sample[];
  /** Directions of the last hours, oldest first. */
  private past: number[] = [];
  private failed = false;
  private chosen?: number;
  private rose?: Rose;
  private limits: number[] = [];
  private angle?: number;
  private loadedFor = "";
  private drawn = 0;
  private run = 0;
  private timer?: ReturnType<typeof setInterval>;

  protected configured(): void {
    if (!this.range || !this.config.ranges.includes(this.range)) this.range = this.config.range;
    this.loadedFor = "";
  }

  protected watched(): (string | undefined)[] {
    const c = this.config;
    return [c.direction, c.direction_average, c.speed, c.gust];
  }

  protected defaultIcon(): string {
    return "mdi:weather-windy";
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.timer = setInterval(() => {
      if (!document.hidden && this.isConnected) void this.load();
    }, RELOAD_MS);
    if (this.samples) void this.load();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.timer);
  }

  /** Values of the sensors in equal steps. Statistics when they exist, else the recorded states. */
  private async read(
    ids: { id?: string; how: "direction" | "mean" | "max" }[],
    span: Span,
    step: number,
  ): Promise<(number | undefined)[][]> {
    const hass = this.hass!;
    const start = Math.floor(span.start / step) * step;
    const period = step === HOUR ? "hour" : "5minute";
    return Promise.all(
      ids.map(async ({ id, how }) => {
        if (!id || !hass.states[id]) return [];
        const kind = hass.states[id].attributes.state_class;
        // Only this class has a true average of angles.
        const stats = how === "direction" ? kind === "measurement_angle" : !!kind;
        const from = { ...span, start };
        let points: Point[] = stats
          ? (await loadStatistics(hass, [{ entity: id, meter: false }], from, period, how))[0]
          : [];
        const hold = !points.length;
        if (hold) [points] = await loadStates(hass, [{ entity: id }], from);
        return steps(points, start, span.end, step, how, hold);
      }),
    );
  }

  private async load(): Promise<void> {
    if (!this.hass) return;
    const c = this.config;
    const run = ++this.run;
    const now = Date.now();
    try {
      const long = RANGES[this.range].ms > 3 * 24 * HOUR;
      const [[deg, speed, gust], [past]] = await Promise.all([
        this.read(
          [
            { id: c.direction, how: "direction" },
            { id: c.speed, how: "mean" },
            { id: c.gust ?? c.speed, how: "max" },
          ],
          spanOf(this.range, now),
          long ? HOUR : 5 * MIN,
        ),
        c.trail
          ? this.read(
              [{ id: c.direction_average ?? c.direction, how: "direction" }],
              { start: now - c.trail_hours * HOUR, end: now, until: now },
              5 * MIN,
            )
          : [[]],
      ]);
      if (run !== this.run) return;
      this.samples = deg.flatMap((d, i) =>
        d === undefined ? [] : [{ deg: d, speed: speed[i], gust: gust[i] }],
      );
      this.past = past.flatMap((d) => (d === undefined ? [] : [d]));
      this.failed = false;
    } catch (err) {
      if (run !== this.run) return;
      console.warn("[iridia-wind]", err);
      if (!this.samples) this.failed = true;
    }
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    const c = this.config;
    const key = [this.range, c.direction, c.direction_average, c.speed, c.gust, c.trail_hours];
    if (this.hass && key.join() !== this.loadedFor) {
      this.loadedFor = key.join();
      void this.load();
    }
  }

  private get unit(): string {
    const { speed, gust } = this.config;
    return unitOf(this.hass?.states[speed ?? gust ?? ""]);
  }

  private levels(): Level[] {
    const own = (this.config.levels ?? []).filter((l) => Number.isFinite(l?.from));
    if (own.length) return [...own].sort((a, b) => a.from - b.from);
    return [0, ...limitsFor(this.unit).limits].map((from) => ({ from }));
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const c = this.config;
    if (changed.has("samples") || changed.has("config") || !this.rose) {
      this.limits = this.levels()
        .slice(1)
        .map((l) => l.from);
      this.rose =
        this.samples &&
        roseOf(
          this.samples,
          Number(c.directions),
          this.limits,
          c.calm ?? limitsFor(this.unit).calm,
        );
      if (changed.has("samples")) this.drawn++;
      if (this.chosen !== undefined && !this.rose?.sectors[this.chosen]?.share)
        this.chosen = undefined;
    }
    const now = readValue(this.hass, c.direction).num;
    if (now !== undefined) this.angle = this.angle === undefined ? now : nearest(this.angle, now);
  }

  protected extra(): unknown {
    const c = this.config;
    const all = c.ranges.filter((r) => r in RANGES);
    return c.range_buttons && all.length > 1
      ? html`<div class="seg" role="group" aria-label="Time shown">
          ${all.map(
            (r) =>
              html`<button
                aria-pressed=${r === this.range}
                aria-label=${RANGES[r].label}
                @click=${() => (this.range = r)}
              >
                ${short(r)}
              </button>`,
          )}
        </div>`
      : nothing;
  }

  private show(n: number | undefined): string {
    if (n === undefined) return "–";
    const text = formatNumber(this.hass, n, this.config.decimals);
    return this.unit ? `${text} ${this.unit}` : text;
  }

  private hue(level: number, levels: Level[]): string {
    return this.color(levels[level].color ?? COLORS[Math.min(level, COLORS.length - 1)]);
  }

  protected body(): unknown {
    const c = this.config;
    if (!c.direction) return this.note("Choose the sensor for the wind direction.");
    if (this.hass && !this.hass.states[c.direction]) return this.note(`Not found: ${c.direction}`);
    const { rose } = this;
    const levels = this.levels();
    const top = rose ? mostly(rose) : "";
    const gust = rose?.gust;
    return html`
      ${
        c.summary
          ? html`<p class="most">
              ${
                this.failed
                  ? "The history could not be loaded."
                  : top
                    ? html`<b>${top}</b
                        >${gust === undefined ? "" : `, ${c.gust ? "gusts" : "wind"} to ${this.show(gust)}`}`
                    : rose
                      ? "No wind recorded in this time."
                      : "\u00a0"
              }
            </p>`
          : nothing
      }
      <div class="rose" style="max-width:${c.size}px">${this.compass(levels)}</div>
      ${c.legend ? this.legend(levels) : nothing}
    `;
  }

  private choose(i?: number): void {
    this.chosen = i === this.chosen ? undefined : i;
  }

  private compass(levels: Level[]) {
    const c = this.config;
    const { rose, chosen } = this;
    const best = Math.max(0.0001, ...(rose?.sectors.map((s) => s.share) ?? []));
    const wide = rose ? 360 / rose.sectors.length : 0;
    const bold = chosen ?? rose?.main;
    const wind = readValue(this.hass, c.speed).num;
    const { limits, calm } = limitsFor(this.unit);
    const moving = wind !== undefined && wind >= (c.calm ?? calm);
    // A few fixed paces, because a new pace starts the movement again.
    const pace = moving ? [9, 6, 4, 2.6][limits.filter((l) => wind >= l).length] : 0;
    const angle = (this.angle ?? 0).toFixed(1);
    const now =
      wind === undefined
        ? this.hue(0, levels)
        : this.hue(this.limits.filter((l) => wind >= l).length, levels);
    const past = c.trail ? trail(this.past, ...TRAIL) : [];
    return svg`<svg viewBox="-160 -160 320 320" role="group" aria-label="Wind rose">
      <defs>
        <clipPath id="disc"><path fill-rule="evenodd" clip-rule="evenodd"
          d="M-${OUT} 0A${OUT} ${OUT} 0 1 1 ${OUT} 0A${OUT} ${OUT} 0 1 1 -${OUT} 0ZM-${HUB} 0A${HUB} ${HUB} 0 1 1 ${HUB} 0A${HUB} ${HUB} 0 1 1 -${HUB} 0Z"/></clipPath>
        <radialGradient id="deep"><stop offset="0.4" stop-color="currentColor" stop-opacity="0"/><stop offset="1" stop-color="currentColor" stop-opacity="0.09"/></radialGradient>
      </defs>
      <circle class="disc" fill="url(#deep)" r=${OUT + 4}></circle>
      <circle class="line" r=${(HUB + OUT) / 2}></circle>
      ${
        c.streaks && pace
          ? svg`<g clip-path="url(#disc)"><g class="turn streaks" style="transform:rotate(${angle}deg);--pace:${pace}s">
              ${[-104, -78, -47, -16, 21, 52, 83, 109].map(
                (x, i) =>
                  svg`<line x1=${x} x2=${x} y1="-160" y2="160" style="animation-delay:-${((i * 37) % 100) / 10}s"></line>`,
              )}
            </g></g>`
          : nothing
      }
      ${Array.from({ length: 16 }, (_, i) =>
        i % 4
          ? svg`<line class="tick ${i % 2 ? "" : "half"}" y1=${-OUT - 4} y2=${-OUT + (i % 2 ? 0 : -1)} transform="rotate(${i * 22.5})"></line>`
          : nothing,
      )}
      ${["N", "E", "S", "W"].map((n, i) => {
        const a = (i * Math.PI) / 2;
        // The arrow takes the place of a letter it points across.
        const under = Math.abs(nearest(0, (this.angle ?? 45) - i * 90)) < 9;
        return svg`<text class="point ${i ? "" : "north"} ${under && this.angle !== undefined ? "under" : ""}" x=${LETTER * Math.sin(a)} y=${-LETTER * Math.cos(a)}>${n}</text>`;
      })}
      ${past.map(
        (d, i) =>
          svg`<path class="trail" d=${d} style="opacity:${(((i + 1) / past.length) ** 1.6 * 0.85).toFixed(2)}"></path>`,
      )}
      ${keyed(
        `${this.range}${rose ? 1 : 0}`,
        svg`<g class="petals">${rose?.sectors.map((s, i) => {
          if (!s.share) return nothing;
          const [a, b] = [s.deg - wide * 0.41, s.deg + wide * 0.41];
          let sum = 0;
          const layers = s.levels.map((l, k) => {
            if (!l) return nothing;
            sum += l;
            const r = HUB + 5 + Math.max(3, (OUT - 4 - HUB - 5) * (sum / best));
            return svg`<path d=${petal(HUB + 4, r, a, b)} fill=${this.hue(k, levels)}></path>`;
          });
          const main = s.levels.indexOf(Math.max(...s.levels));
          return svg`<g class="petal ${i === bold ? "bold" : ""}" style="color:${this.hue(main, levels)}">${layers.reverse()}</g>`;
        })}</g>`,
      )}
      ${rose?.sectors.map((s, i) =>
        s.share
          ? svg`<path class="hit" role="button" tabindex="0" aria-pressed=${i === chosen}
              aria-label="${s.name}, ${this.percent(s.share)} of the time"
              d=${petal(HUB + 2, OUT + 4, s.deg - wide / 2, s.deg + wide / 2, 0)}
              @click=${() => this.choose(i)}
              @keydown=${(e: KeyboardEvent) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                this.choose(i);
              }}></path>`
          : nothing,
      )}
      ${
        this.angle === undefined
          ? nothing
          : svg`<g class="turn arrow" style="transform:rotate(${angle}deg);color:${now}">
              <path d="M0 -126L11 -153Q0 -147 -11 -153Z"></path></g>`
      }
      ${this.hub(now)}
    </svg>`;
  }

  private percent(share: number): string {
    return `${share < 0.095 ? formatNumber(this.hass, share * 100, 1) : Math.round(share * 100)}%`;
  }

  /** The middle: the wind now, or what was tapped. */
  private hub(now: string) {
    const c = this.config;
    const s = this.chosen === undefined ? undefined : this.rose?.sectors[this.chosen];
    if (s)
      return svg`<g class="hub" @click=${() => this.choose()}>
        <circle r=${HUB}></circle>
        <text class="from" y="-27">${s.name}</text>
        <text class="now" y="4">${this.percent(s.share)}</text>
        <text y="28">of the time</text>
      </g>`;
    const deg = readValue(this.hass, c.direction_average ?? c.direction).num;
    const speed = readValue(this.hass, c.speed, { decimals: c.decimals });
    const gust = readValue(this.hass, c.gust, { decimals: c.decimals });
    return svg`<g class="hub" role="button" tabindex="0" aria-label="The wind now"
        ${this.press(tappable({ entity: c.speed ?? c.direction }))}>
      <circle r=${HUB}></circle>
      ${
        deg === undefined
          ? nothing
          : svg`<text class="from" style="fill:color-mix(in srgb, ${now} 80%, var(--ir-ink))" y=${c.speed ? -30 : -8}>${nameOfDirection(deg)}<tspan> ${Math.round(deg)}°</tspan></text>`
      }
      ${
        c.speed
          ? svg`<text class="now" y="-3">${speed.text}</text><text y="19">${speed.unit}</text>`
          : nothing
      }
      ${c.gust ? svg`<text class="gust" y="35">gusts ${gust.text}</text>` : nothing}
    </g>`;
  }

  private legend(levels: Level[]) {
    const s = this.chosen === undefined ? undefined : this.rose?.sectors[this.chosen];
    if (s)
      return html`<div class="key">
        ${s.mean === undefined ? nothing : html`<span>Average <b>${this.show(s.mean)}</b></span>`}
        ${
          s.gust === undefined
            ? nothing
            : html`<span
                >${this.config.gust ? "Strongest gust" : "Strongest"}
                <b>${this.show(s.gust)}</b></span
              >`
        }
      </div>`;
    if (!this.config.speed) return nothing;
    const calm = this.rose?.calm ?? 0;
    return html`<div class="key">
      ${levels.map((l, i) => {
        const next = levels[i + 1]?.from;
        return html`<span
          ><i style="background:${this.hue(i, levels)}"></i>${
            next === undefined ? `${l.from}+ ${this.unit}` : `${l.from}–${next}`
          }</span
        >`;
      })}
      ${calm >= 0.005 ? html`<span><i class="calm"></i>Calm ${this.percent(calm)}</span>` : nothing}
    </div>`;
  }

  getCardSize(): number {
    return 8;
  }

  static styles = [
    shell,
    css`
      .head .seg {
        flex: none;
        flex-wrap: nowrap;
        margin: -4px 0;
      }
      .head .seg button {
        padding: 0 11px;
        white-space: nowrap;
      }
      .most {
        margin: -6px 0 0;
        color: var(--ir-soft);
      }
      .most b {
        color: var(--ir-ink);
        font-weight: 600;
      }
      .rose {
        width: 100%;
        margin: 0 auto;
      }
      svg {
        display: block;
        width: 100%;
        overflow: visible;
      }
      .disc {
        stroke: color-mix(in srgb, var(--ir-ink) 26%, transparent);
      }
      .line {
        fill: none;
        stroke: color-mix(in srgb, var(--ir-ink) 9%, transparent);
      }
      .tick {
        stroke: color-mix(in srgb, var(--ir-ink) 34%, transparent);
        stroke-width: 1.5;
      }
      .tick.half {
        stroke: color-mix(in srgb, var(--ir-ink) 60%, transparent);
        stroke-width: 2;
      }
      text {
        text-anchor: middle;
        dominant-baseline: central;
        fill: var(--ir-soft);
        font-size: 12.5px;
      }
      .point {
        font-size: 15px;
        font-weight: 600;
        transition: opacity 0.5s;
      }
      .under {
        opacity: 0;
      }
      .north {
        fill: var(--ir-ink);
      }
      .turn {
        transition: transform 1.6s cubic-bezier(0.3, 0.8, 0.3, 1);
      }
      .streaks line {
        stroke: var(--ir-ink);
        stroke-width: 1.2;
        stroke-linecap: round;
        stroke-dasharray: 34 136;
        opacity: 0.2;
        animation: blow var(--pace) linear infinite;
      }
      @keyframes blow {
        from {
          stroke-dashoffset: 170;
        }
        to {
          stroke-dashoffset: 0;
        }
      }
      .trail {
        fill: none;
        stroke: var(--ir-ink);
        stroke-width: 2.5;
      }
      .arrow {
        pointer-events: none;
      }
      .arrow path {
        fill: var(--ir-ink);
        stroke: var(--ir-ink);
        stroke-width: 2;
        stroke-linejoin: round;
        filter: drop-shadow(0 0 3px currentColor) drop-shadow(0 0 8px currentColor);
      }
      .petals {
        animation: open 0.6s cubic-bezier(0.2, 0.8, 0.2, 1);
      }
      @keyframes open {
        from {
          transform: scale(0.62);
          opacity: 0;
        }
      }
      .petal {
        opacity: 0.68;
        transition: opacity 0.25s;
      }
      .petal.bold {
        opacity: 1;
        filter: drop-shadow(0 0 7px color-mix(in srgb, currentColor 55%, transparent));
      }
      .hit {
        fill: transparent;
        cursor: pointer;
        outline: none;
        -webkit-tap-highlight-color: transparent;
      }
      .hit:focus-visible {
        stroke: var(--ir-ink);
        stroke-width: 2;
      }
      @media (hover: hover) {
        .hit:hover {
          fill: color-mix(in srgb, var(--ir-ink) 7%, transparent);
        }
      }
      .hub {
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-tap-highlight-color: transparent;
      }
      .hub circle {
        fill: color-mix(in srgb, var(--ir-ink) 5%, transparent);
        stroke: color-mix(in srgb, var(--ir-ink) 18%, transparent);
      }
      .hub:focus-visible {
        outline: none;
      }
      .hub:focus-visible circle {
        stroke: var(--ir-ink);
        stroke-width: 2;
      }
      .hub .now {
        fill: var(--ir-ink);
        font-size: 34px;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
      }
      .hub .from {
        fill: var(--ir-accent-text);
        font-size: 14.5px;
        font-weight: 650;
      }
      .hub tspan {
        fill: var(--ir-soft);
        font-weight: 500;
      }
      .key {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 4px 12px;
        min-height: 20px;
        font-size: 13px;
        color: var(--ir-soft);
      }
      .key span {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
      }
      .key b {
        color: var(--ir-ink);
        font-weight: 600;
      }
      .key i {
        width: 10px;
        height: 10px;
        border-radius: 4px;
      }
      .key .calm {
        border: 1.5px solid var(--ir-soft);
      }
      @media (prefers-reduced-motion: reduce) {
        .streaks line,
        .petals {
          animation: none;
        }
      }
    `,
  ];
}
