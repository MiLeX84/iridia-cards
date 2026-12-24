import { css, html, nothing } from "lit";
import {
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { ENERGY } from "../core/colors";
import { formatDay, formatNumber, unitFactor } from "../core/format";
import type { Hass } from "../core/ha";
import { LoadingCard, barCss, factsCss, segments, type Fact } from "../core/loading";
import { shell } from "../core/looks";
import {
  choice,
  colour,
  entity,
  flag,
  items,
  list,
  number,
  text,
  type Options,
} from "../core/options";
import { ticks } from "../core/plot";
import { loadStatistics, type Period } from "../core/series";

export const SPANS = {
  week: { short: "7 d", label: "7 days", period: "day", count: 7 },
  month: { short: "30 d", label: "30 days", period: "day", count: 30 },
  year: { short: "12 mo", label: "12 months", period: "month", count: 12 },
} as const satisfies Record<
  string,
  { short: string; label: string; period: Period; count: number }
>;
export type SpanName = keyof typeof SPANS;

interface More {
  entity: string;
  name?: string;
}

interface Config extends BaseConfig {
  solar?: string | string[];
  home?: string;
  import?: string;
  export?: string;
  expected?: string;
  more?: (string | More)[];
  range: SpanName;
  ranges: SpanName[];
  range_buttons: boolean;
  summary: boolean;
  values: boolean;
  axis: boolean;
  solar_color: string;
  home_color: string;
  import_color: string;
  export_color: string;
  height: number;
}

const FLOWS = ["solar", "import", "home", "export"] as const;
type Flow = (typeof FLOWS)[number];
const NAMES: Record<Flow, string> = {
  solar: "Solar",
  import: "Imported",
  home: "House",
  export: "Exported",
};

/** One day or month. Everything in kWh; a part without a sensor or data is left out. */
export interface Slot extends Partial<Record<Flow | "expected", number>> {
  t: number;
  more: (number | undefined)[];
}

const moreOptions: Options = [
  entity("entity", "Meter", ["sensor"], { required: true }),
  text("name", "Name"),
];

/** Beginnings of the days or months to show, the last one is now. */
export function slotTimes(span: SpanName, now = Date.now()): number[] {
  const { period, count } = SPANS[span];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    if (period === "month") d.setMonth(d.getMonth() - (count - 1 - i), 1);
    else d.setDate(d.getDate() - (count - 1 - i));
    return d.getTime();
  });
}

const hasData = (s: Slot): boolean => FLOWS.some((k) => s[k] !== undefined);

/** Without the empty time before the meters existed, but never fewer than four. */
export function trimmed(slots: Slot[]): Slot[] {
  const first = slots.findIndex(hasData);
  return first < 0 ? slots : slots.slice(Math.min(first, Math.max(0, slots.length - 4)));
}

/** All slots together. */
export function sumOf(slots: readonly Slot[]): Slot {
  const add = (get: (s: Slot) => number | undefined) =>
    slots.reduce<number | undefined>((t, s) => {
      const v = get(s);
      return v === undefined ? t : (t ?? 0) + v;
    }, undefined);
  const out: Slot = { t: slots[0]?.t ?? 0, more: [] };
  for (const k of [...FLOWS, "expected"] as const) out[k] = add((s) => s[k]);
  out.more = (slots[0]?.more ?? []).map((_, i) => add((s) => s.more[i]));
  return out;
}

/** How much of what the house used did not have to be bought: the part that solar covered. */
export const solarShare = (s: Slot): number | undefined =>
  s.home && s.import !== undefined ? Math.min(1, Math.max(0, 1 - s.import / s.home)) : undefined;

function sensors(hass?: Hass): Record<string, unknown> {
  const find = (yes: RegExp, no = /cost|forecast|power|price/): string | undefined =>
    Object.values(hass?.states ?? {}).find(
      (e) =>
        e.attributes.device_class === "energy" &&
        e.attributes.state_class &&
        yes.test(e.entity_id) &&
        !no.test(e.entity_id),
    )?.entity_id;
  const out = {
    solar: find(/solar|pv/),
    home: find(/home|house|load|consumption/),
    import: find(/import/),
    export: find(/export/),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

export class IridiaHistory extends LoadingCard<Config> {
  static info: CardInfo = {
    type: "iridia-history",
    name: "Iridia Energy History",
    description: "What came in and what went out, per day or per month, around one line.",
    options: [
      ...headOptions,
      entity("solar", "Solar, made", ["sensor"], {
        selector: { entity: { multiple: true, filter: [{ domain: ["sensor"] }] } },
        help: "Meters in kWh that count up, also ones that start again each day.",
      }),
      entity("import", "Grid, bought", ["sensor"]),
      entity("home", "House, used", ["sensor"]),
      entity("export", "Grid, sold", ["sensor"]),
      entity("expected", "Solar, expected", ["sensor"], {
        help: "A mark on each bar shows what the panels could have made.",
      }),
      list("more", "More numbers", moreOptions, "entity", {
        subtitle: "name",
        help: "Meters that only show as a number below the others.",
      }),
      choice(
        "range",
        "Time shown first",
        Object.entries(SPANS).map(([k, v]) => [k, v.label] as const),
        "month",
      ),
      {
        name: "ranges",
        label: "Times to choose from",
        selector: {
          select: {
            multiple: true,
            mode: "list",
            options: Object.entries(SPANS).map(([value, v]) => ({ value, label: v.label })),
          },
        },
        default: ["week", "month", "year"],
        when: (c) => c.range_buttons !== false,
      },
      flag("range_buttons", "Time buttons", true),
      flag("summary", "Line with the share of solar", true),
      flag("values", "Numbers", true),
      flag("axis", "Dates and amounts", true),
      ...commonOptions,
      { ...colour("solar_color", "Solar"), section: "look", default: ENERGY.solar },
      { ...colour("import_color", "Bought"), section: "look", default: "orange" },
      { ...colour("home_color", "House"), section: "look", default: ENERGY.home },
      { ...colour("export_color", "Sold"), section: "look", default: ENERGY.grid },
      number("height", "Least height of the bars", 80, 800, {
        unit: "px",
        section: "look",
        default: 190,
      }),
      ...tapOptions,
    ],
    stub: (hass) => ({ title: "Energy history", ...sensors(hass) }),
    grid: { columns: 12, rows: "auto", min_columns: 4 },
  };

  static properties = {
    ...LoadingCard.properties,
    range: { state: true },
    slots: { state: true },
    chosen: { state: true },
  };

  private range!: SpanName;
  private slots?: Slot[];
  private chosen?: number;
  private more: More[] = [];

  protected configured(): void {
    const c = this.config;
    this.more = items<More>(c.more).filter((m) => m.entity);
    if (!this.range || !c.ranges.includes(this.range)) this.range = c.range;
  }

  protected watched(): string[] {
    return [];
  }

  protected defaultIcon(): string {
    return "mdi:chart-bar";
  }

  private get solar(): string[] {
    const s = this.config.solar;
    return s ? [s].flat() : [];
  }

  private get flows(): Flow[] {
    return FLOWS.filter((k) => (k === "solar" ? this.solar.length : this.config[k]));
  }

  protected wanted(): string {
    const c = this.config;
    const more = this.more.map((m) => m.entity);
    return [this.range, this.solar, c.import, c.home, c.export, c.expected, more].join("|");
  }

  protected async fetch(): Promise<() => void> {
    const hass = this.hass!;
    const c = this.config;
    const { period } = SPANS[this.range];
    const times = slotTimes(this.range);
    const now = Date.now();
    const parts = [
      ...this.solar,
      c.import,
      c.home,
      c.export,
      c.expected,
      ...this.more.map((m) => m.entity),
    ].map((id) => id ?? "");
    const ids = parts.filter((id) => id && hass.states[id]);
    const found = await loadStatistics(
      hass,
      ids.map((id) => ({ entity: id, meter: true })),
      { start: times[0], end: now, until: now },
      period,
    );
    const read = (id: string): (number | undefined)[] => {
      const points = found[ids.indexOf(id)] ?? [];
      const each = unitFactor(hass.states[id]?.attributes.unit_of_measurement, "kWh");
      return times.map((t, i) => {
        const end = times[i + 1] ?? Infinity;
        const here = points.filter((p) => p[0] >= t && p[0] < end);
        // A meter that was replaced can jump back; less than nothing was not used.
        return here.length ? Math.max(0, here.reduce((a, p) => a + p[1], 0) * each) : undefined;
      });
    };
    const all = parts.map(read);
    const n = this.solar.length;
    const slots = times.map((t, i): Slot => {
      const sun = all.slice(0, n).flatMap((r) => (r[i] === undefined ? [] : [r[i]]));
      return {
        t,
        solar: sun.length ? sun.reduce((a, b) => a + b, 0) : undefined,
        import: all[n][i],
        home: all[n + 1][i],
        export: all[n + 2][i],
        expected: all[n + 3][i],
        more: all.slice(n + 4).map((r) => r[i]),
      };
    });
    return () => {
      this.slots = trimmed(slots);
      this.chosen = undefined;
    };
  }

  protected extra(): unknown {
    const c = this.config;
    const all = c.ranges.filter((r) => r in SPANS);
    return c.range_buttons && all.length > 1
      ? segments(
          "Time shown",
          all.map((r) => [r, SPANS[r].short, SPANS[r].label] as const),
          this.range,
          (r) => (this.range = r),
        )
      : nothing;
  }

  private kwh(n: number | undefined): string {
    if (n === undefined) return "–";
    return formatNumber(this.hass, n, n >= 100 ? 0 : 1);
  }

  private hue(k: Flow): string {
    return this.color(this.config[`${k}_color`]);
  }

  protected body(): unknown {
    const c = this.config;
    const { flows, slots } = this;
    if (!flows.length) return this.note("Choose the meters of your home.");
    const n = slots?.length ?? 0;
    const over = this.at === undefined || !n ? undefined : Math.min(n - 1, Math.floor(this.at * n));
    const index = over ?? this.chosen;
    const one = index === undefined ? undefined : slots?.[index];
    const shown = one ?? sumOf(slots ?? []);
    const facts = flows.map((k): Fact => ({
      label: NAMES[k],
      text: this.kwh(shown[k]),
      unit: "kWh",
      color: this.hue(k),
    }));
    const small = [
      ...(c.expected ? [["Expected", shown.expected] as const] : []),
      ...this.more.map((m, i) => [m.name ?? m.entity, shown.more[i]] as const),
    ];
    return html`
      ${c.summary ? html`<p class="sum">${this.summary(shown, !!one)}</p>` : nothing}
      ${
        c.values
          ? html`<div class="facts">
              ${facts.map(
                (f) =>
                  html`<div style="--c:${f.color}">
                    <span>${f.label}</span><b>${f.text}<small>${f.unit}</small></b>
                  </div>`,
              )}
            </div>`
          : nothing
      }
      ${
        small.length
          ? html`<div class="small">
              ${small.map(([name, v]) => html`<span>${name} <b class="num">${this.kwh(v)}</b></span>`)}
            </div>`
          : nothing
      }
      ${this.chart(slots ?? [], index)}
    `;
  }

  private summary(s: Slot, one: boolean): unknown {
    if (this.failed && !this.slots) return "The history could not be loaded.";
    const share = this.solar.length ? solarShare(s) : undefined;
    const when = one ? this.when(s.t, true) : SPANS[this.range].label;
    return html`<b>${when}</b
      >${share === undefined ? "" : `, ${Math.round(share * 100)}% covered by solar`}`;
  }

  private when(t: number, full = false): string {
    if (SPANS[this.range].period === "month")
      return formatDay(
        this.hass,
        t,
        full ? { month: "long", year: "numeric" } : { month: "short" },
      );
    if (full) return formatDay(this.hass, t);
    return formatDay(
      this.hass,
      t,
      this.range === "week" ? { weekday: "short" } : { day: "numeric" },
    );
  }

  private chart(slots: Slot[], index?: number) {
    const c = this.config;
    const ins = (s: Slot) => Math.max((s.solar ?? 0) + (s.import ?? 0), s.expected ?? 0);
    const outs = (s: Slot) => (s.home ?? 0) + (s.export ?? 0);
    const top = Math.max(0, ...slots.map(ins));
    const low = Math.max(0, ...slots.map(outs));
    const all = top + low || 1;
    const part = (n: number, of: number) => `${of ? ((n / of) * 100).toFixed(2) : 0}%`;
    const step = ticks(0, Math.max(top, low), 3);
    const lines = [
      ...step.filter((v) => v <= top).map((v) => ({ v, at: ((top - v) / all) * 100 })),
      ...step.filter((v) => v && v <= low).map((v) => ({ v, at: ((top + v) / all) * 100 })),
    ];
    const { move, leave } = this.follows(".bars");
    // Dates that fit: about eight, counted back from today.
    const every = slots.length > 12 ? Math.ceil(slots.length / 8) : 1;
    const piece = (k: Flow, s: Slot, of: number) =>
      s[k] ? html`<i style="height:${part(s[k]!, of)};background:${this.hue(k)}"></i>` : nothing;
    return html`<div class="chart ${c.axis ? "" : "bare"}" style="min-height:${c.height}px">
      <div class="grid" aria-hidden="true">
        ${lines.map(
          (l) =>
            html`<span class=${l.v ? "" : "zero"} style="top:${l.at.toFixed(2)}%"
              ><em>${c.axis ? formatNumber(this.hass, l.v, l.v % 1 ? 1 : 0) : ""}</em></span
            >`,
        )}
      </div>
      <div
        class="bars"
        style="grid-template-columns:repeat(${Math.max(1, slots.length)},1fr)"
        @pointermove=${move}
        @pointerdown=${move}
        @pointerleave=${leave}
        @pointercancel=${leave}
        @pointerup=${(e: PointerEvent) => e.pointerType !== "mouse" && leave()}
      >
        ${slots.map(
          (s, i) =>
            html`<button
              class="slot ${index === undefined ? "" : i === index ? "on" : "off"}"
              aria-pressed=${i === this.chosen}
              aria-label="${this.when(s.t, true)}: ${this.flows
                .map((k) => `${NAMES[k]} ${this.kwh(s[k])} kWh`)
                .join(", ")}"
              @click=${() => (this.chosen = this.chosen === i ? undefined : i)}
            >
              <span class="up" style="height:${part(top, all)}">
                ${piece("import", s, top)}${piece("solar", s, top)}
                ${s.expected ? html`<u style="bottom:${part(s.expected, top)}"></u>` : nothing}
              </span>
              <span class="down" style="height:${part(low, all)}">
                ${piece("home", s, low)}${piece("export", s, low)}
              </span>
              ${
                c.axis
                  ? html`<span class="date"
                      >${(slots.length - 1 - i) % every === 0 ? this.when(s.t) : ""}</span
                    >`
                  : nothing
              }
            </button>`,
        )}
      </div>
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
      .small {
        display: flex;
        flex-wrap: wrap;
        gap: 2px 14px;
        font-size: 13px;
        color: var(--ir-soft);
      }
      .small b {
        color: var(--ir-ink);
        font-weight: 600;
      }
      .chart {
        flex: 1;
        position: relative;
        display: flex;
        padding: 6px 0 22px 34px;
        margin-inline-start: -4px;
      }
      .chart.bare {
        padding: 0;
        margin: 0;
      }
      .grid {
        position: absolute;
        inset: 6px 0 22px 34px;
        pointer-events: none;
      }
      .bare .grid {
        inset: 0;
      }
      .grid span {
        position: absolute;
        inset-inline: 0;
        border-top: 1px solid color-mix(in srgb, var(--ir-ink) 9%, transparent);
      }
      .grid .zero {
        border-top-color: color-mix(in srgb, var(--ir-ink) 45%, transparent);
      }
      .grid em {
        position: absolute;
        inset-inline-end: calc(100% + 7px);
        transform: translateY(-50%);
        font-style: normal;
        font-size: 12px;
        color: var(--ir-soft);
      }
      .bars {
        flex: 1;
        display: grid;
        position: relative;
        touch-action: pan-y;
      }
      .slot {
        position: relative;
        display: block;
        height: 100%;
        padding: 0 max(1px, 11%);
        transition: opacity 0.2s;
        touch-action: pan-y;
      }
      .slot.off {
        opacity: 0.38;
      }
      .up,
      .down {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 1.5px;
        max-width: 46px;
        margin: 0 auto;
      }
      .up {
        justify-content: flex-end;
        padding-bottom: 1.5px;
      }
      .down {
        padding-top: 1.5px;
      }
      i {
        display: block;
        flex: none;
        min-height: 1.5px;
        border-radius: 2px;
        transition: height 0.6s cubic-bezier(0.2, 0.8, 0.2, 1);
      }
      .up i:first-child {
        border-radius: 5px 5px 2px 2px;
      }
      .down i:last-of-type {
        border-radius: 2px 2px 5px 5px;
      }
      u {
        position: absolute;
        inset-inline: -1.5px;
        height: 2px;
        border-radius: 1px;
        background: var(--ir-ink);
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--ir-tint) 70%, transparent);
      }
      .date {
        position: absolute;
        top: calc(100% + 5px);
        left: 50%;
        transform: translateX(-50%);
        font-size: 12px;
        line-height: 1.3;
        color: var(--ir-soft);
        white-space: nowrap;
      }
      .on .date {
        color: var(--ir-ink);
      }
      @media (prefers-reduced-motion: reduce) {
        i {
          transition: none;
        }
      }
    `,
  ];
}
