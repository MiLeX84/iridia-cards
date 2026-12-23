import type { ECharts, EChartsOption, SeriesOption } from "echarts";
import * as echarts from "echarts";
import { css, html, nothing, type PropertyValues } from "lit";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { SERIES, computed, withAlpha } from "../core/colors";
import {
  autoDecimals,
  formatDay,
  formatHour,
  formatNumber,
  formatTime,
  readValue,
  numberParts,
  shownUnit,
  unitFactor,
  withUnit,
} from "../core/format";
import { isUnavailable, nameOf, pick } from "../core/ha";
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
import {
  PERIOD_MS,
  RANGES,
  hasStatistics,
  increases,
  isMeter,
  loadStates,
  loadStatistics,
  numeric,
  periodOf,
  spanOf,
  thin,
  type Period,
  type Point,
  type Range,
} from "../core/series";

type Style = "auto" | "area" | "line" | "bar" | "step";

interface Item {
  entity: string;
  name?: string;
  color?: string;
  style?: Style;
  attribute?: string;
  unit?: string;
  decimals?: number;
  scale?: number;
  invert?: boolean;
  dashed?: boolean;
}

interface Guide {
  value: number;
  label?: string;
  color?: string;
}

interface Config extends BaseConfig {
  entities: (Item | string)[];
  range: Range;
  ranges: Range[];
  style: Style;
  legend: boolean;
  fill: boolean;
  grid_lines: boolean;
  range_buttons: boolean;
  smooth: boolean;
  time_axis: boolean;
  value_axis: boolean;
  current_values: boolean;
  tooltip: boolean;
  from_zero: boolean;
  stacked: boolean;
  zoom: boolean;
  height?: number;
  min?: number;
  max?: number;
  lines?: Guide[];
}

const STYLES = [
  ["auto", "Automatic"],
  ["area", "Filled line"],
  ["line", "Line"],
  ["bar", "Bars"],
  ["step", "Steps"],
] as const;

const itemOptions: Options = [
  entity("entity", "Entity", undefined, { required: true }),
  text("name", "Name"),
  colour(),
  choice("style", "Drawn as", STYLES, "auto"),
  text("attribute", "Attribute", { help: "Draws an attribute instead of the state." }),
  text("unit", "Unit", { help: "MWh, Wh, MW and W are converted to the kWh or kW chosen here." }),
  number("decimals", "Decimals", 0, 5),
  number("scale", "Multiply by", -100000, 100000, { step: 0.001 }),
  { ...flag("invert", "Below zero", false), section: "content" },
  { ...flag("dashed", "Dashed", false), section: "content" },
];

const guideOptions: Options = [
  number("value", "Value", -100000, 100000, { step: 0.1, required: true }),
  text("label", "Label"),
  colour(),
];

const rangeChoices = Object.entries(RANGES).map(([value, r]) => ({ value, label: r.label }));

interface Loaded extends Item {
  points: Point[];
  meter: boolean;
  bar: boolean;
  period?: Period;
}

const RELOAD_MS = 10 * 60_000;

export class IridiaGraph extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-graph",
    name: "Iridia Graph",
    description: "Lines, filled lines and bars with buttons for hours, days and months.",
    options: [
      ...headOptions,
      list("entities", "Entities", itemOptions, "entity", { required: true, subtitle: "name" }),
      choice(
        "range",
        "Time shown first",
        rangeChoices.map((r) => [r.value, r.label] as const),
        "24h",
      ),
      {
        name: "ranges",
        label: "Range buttons",
        selector: { select: { multiple: true, mode: "list", options: rangeChoices } },
        default: ["24h", "7d", "30d"],
        when: (c) => c.range_buttons === true,
      },
      choice("style", "Drawn as", STYLES, "auto", {
        help: "Automatic uses bars for meters and filled lines for the rest.",
      }),
      flag("range_buttons", "Range buttons", true),
      flag("legend", "Legend", true, "Tap a name in it to hide that line."),
      flag("current_values", "Values in the legend", true),
      flag("fill", "Fill under lines", true),
      flag("smooth", "Smooth lines", true),
      flag("grid_lines", "Grid lines", true),
      flag("time_axis", "Time axis", true),
      flag("value_axis", "Value axis", true),
      flag("tooltip", "Details on touch", true),
      flag("stacked", "Stacked", false),
      flag("from_zero", "Start at zero", false),
      flag("zoom", "Zoom", false, "Pinch, or scroll the mouse wheel over the graph."),
      list("lines", "Marker lines", guideOptions, "label", { subtitle: "value" }),
      ...commonOptions,
      number("height", "Graph height", 40, 1000, { unit: "px", section: "look" }),
      number("min", "Axis from", -100000, 100000, { step: 0.1, section: "look" }),
      number("max", "Axis to", -100000, 100000, { step: 0.1, section: "look" }),
      ...tapOptions,
    ],
    stub: (hass) => {
      const [first] = pick(
        hass,
        1,
        (e) => e.attributes.state_class === "measurement" && !isUnavailable(e),
      );
      const [any] = pick(hass, 1, (e) => numeric(e.state) !== undefined);
      return { title: "Graph", entities: first ? [first] : any ? [any] : [] };
    },
    suggest: (hass, id) =>
      hass.states[id]?.attributes.state_class ? { title: nameOf(hass, id), entities: [id] } : null,
    grid: { columns: 12, rows: "auto", min_columns: 4 },
  };

  static properties = {
    ...IridiaCard.properties,
    range: { state: true },
    hidden_: { state: true },
    data: { state: true },
    failed: { state: true },
  };

  private range!: Range;
  private hidden_ = new Set<string>();
  private data?: Loaded[];
  private failed?: string;
  private list: Item[] = [];
  private chart?: ECharts;
  private ro?: ResizeObserver;
  private run = 0;
  private loadedFor = "";
  private timer?: ReturnType<typeof setInterval>;
  private drawTimer?: ReturnType<typeof setTimeout>;

  protected configured(): void {
    this.list = items<Item>(this.config.entities);
    if (!this.range || !this.written.range || this.range !== this.config.range)
      this.range = this.config.range;
    this.loadedFor = "";
  }

  protected watched(): string[] {
    return this.list.map((i) => i.entity);
  }

  protected defaultIcon(): string {
    return "mdi:chart-line";
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.timer = setInterval(() => {
      if (!document.hidden && this.isConnected) void this.load();
    }, RELOAD_MS);
    if (this.data) void this.load();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.timer);
    clearTimeout(this.drawTimer);
    this.ro?.disconnect();
    this.ro = undefined;
    this.chart?.dispose();
    this.chart = undefined;
  }

  private bars(i: Item): boolean {
    const s = i.style && i.style !== "auto" ? i.style : this.config.style;
    return s === "bar" || (s === "auto" && !i.attribute && isMeter(this.hass, i.entity));
  }

  private async load(): Promise<void> {
    const hass = this.hass;
    if (!hass) return;
    const run = ++this.run;
    const span = spanOf(this.range);
    try {
      const plan = this.list.map((i): Loaded => {
        const bar = this.bars(i);
        const meter = bar && !i.attribute && isMeter(hass, i.entity);
        const period = periodOf(this.range, bar);
        const stats = !i.attribute && hasStatistics(hass, i.entity) && (!bar || meter || !!period);
        return { ...i, points: [], bar, meter, period: stats ? period : undefined };
      });
      const groups = new Map<Period | undefined, Loaded[]>();
      for (const p of plan) groups.set(p.period, [...(groups.get(p.period) ?? []), p]);
      await Promise.all(
        [...groups].map(async ([period, g]) => {
          const got = period
            ? await loadStatistics(hass, g, span, period)
            : await loadStates(hass, g, span);
          g.forEach((p, i) => (p.points = got[i]));
          // Statistics come once an hour, so a new sensor has none yet.
          const empty = period ? g.filter((p) => !p.points.length) : [];
          if (empty.length) {
            const raw = await loadStates(hass, empty, span);
            empty.forEach((p, i) => {
              p.points = raw[i];
              p.period = undefined;
            });
          }
        }),
      );
      if (run !== this.run) return;
      const bucket = PERIOD_MS[periodOf(this.range, true)!];
      for (const p of plan) {
        if (p.meter && !p.period) p.points = increases(p.points, bucket, span.start);
        else if (!p.period) p.points = thin(p.points, 700);
      }
      this.data = plan;
      this.failed = undefined;
    } catch (err) {
      if (run !== this.run) return;
      console.warn("[iridia-graph]", err);
      // Keep the old graph; only say so when there is nothing to show.
      if (!this.data) this.failed = "The history could not be loaded.";
    }
  }

  protected updated(changed: PropertyValues): void {
    const key = `${this.range}|${JSON.stringify(this.config.entities)}|${this.config.style}`;
    if (this.hass && key !== this.loadedFor) {
      this.loadedFor = key;
      void this.load();
    }
    if (changed.has("hass") && changed.size === 1) {
      this.live();
      this.drawTimer ??= setTimeout(() => {
        this.drawTimer = undefined;
        this.draw();
      }, 1000);
    } else this.draw();
  }

  /** Adds the newest states to the end of the lines, without loading again. */
  private live(): void {
    for (const d of this.data ?? []) {
      const e = this.hass?.states[d.entity];
      if (!e || d.bar || d.period || isUnavailable(e)) continue;
      const v = numeric(d.attribute ? e.attributes[d.attribute] : e.state);
      const t = Date.parse(d.attribute ? e.last_updated : e.last_changed);
      const last = d.points[d.points.length - 1];
      if (v !== undefined && (!last || t > last[0])) d.points.push([t, v]);
    }
  }

  /** From the sensor's numbers to the ones shown. An own `scale` always wins. */
  private factor(i: Item): number {
    if (i.scale !== undefined || i.attribute) return i.scale ?? 1;
    return unitFactor(this.hass?.states[i.entity]?.attributes.unit_of_measurement, this.unit(i));
  }

  private unit(i: Item): string {
    if (i.unit !== undefined) return i.unit;
    if (i.attribute) return "";
    return shownUnit(this.hass?.states[i.entity]?.attributes.unit_of_measurement);
  }

  private hue(i: Item, n: number): string {
    return this.color(i.color ?? SERIES[n % SERIES.length]);
  }

  private label = (i: Item): string => i.name ?? nameOf(this.hass, i.entity);

  private draw(): void {
    const el = this.renderRoot.querySelector<HTMLElement>(".plot");
    if (!el || !this.data) return;
    if (this.chart && this.chart.getDom() !== el) {
      this.chart.dispose();
      this.chart = undefined;
      this.ro?.disconnect();
      this.ro = undefined;
    }
    if (!this.ro) {
      this.ro = new ResizeObserver(() => {
        if (this.chart) {
          this.chart.resize();
          this.draw();
        } else this.draw();
      });
      this.ro.observe(el);
    }
    if (!el.clientWidth || !el.clientHeight) return;
    this.chart ??= echarts.init(el, undefined, { renderer: "canvas" });
    this.chart.setOption(this.option(el), { notMerge: true });
  }

  private option(el: HTMLElement): EChartsOption {
    const c = this.config;
    const hass = this.hass;
    const css = getComputedStyle(el);
    const ink = css.color;
    const soft = computed(this, "var(--ir-soft)");
    const rule = withAlpha(ink, 0.13);
    const font = css.fontFamily;
    const span = spanOf(this.range);
    const now = Date.now();
    const shown = this.data!.map((d, n) => ({ d, n })).filter(({ d }) => !this.isHidden(d));
    const units = [...new Set(shown.map(({ d }) => this.unit(d)))].slice(0, 2);
    const bars = shown.filter(({ d }) => d.bar);
    const barPeriod = periodOf(this.range, true)!;
    const wide = el.clientWidth > 460;

    const series: SeriesOption[] = shown.map(({ d, n }) => {
      const col = computed(this, this.hue(d, n));
      const k = this.factor(d) * (d.invert ? -1 : 1);
      const style = d.style && d.style !== "auto" ? d.style : c.style;
      const axis = Math.max(0, units.indexOf(this.unit(d)));
      const pts = d.points.map(([t, v]): Point => [t, v * k]);
      if (d.bar)
        return {
          type: "bar",
          name: this.label(d),
          yAxisIndex: axis,
          // Bars stand in the middle of their hour or day.
          data: pts.map(([t, v]): Point => [t + PERIOD_MS[barPeriod] / 2, v]),
          stack: c.stacked ? "bars" : undefined,
          barMaxWidth: 22,
          barWidth: this.barWidth(el.clientWidth, span, bars.length, PERIOD_MS[barPeriod]),
          barGap: "12%",
          itemStyle: {
            color: col,
            borderRadius: c.stacked ? 0 : d.invert ? [0, 0, 4, 4] : [4, 4, 0, 0],
          },
          emphasis: { disabled: true },
          animation: c.animate,
        };
      const last = pts[pts.length - 1];
      if (last && last[0] < now && !d.period) pts.push([now, last[1]]);
      const step =
        style === "step" || (hass && numericOnly(hass.states[d.entity]?.state) === false);
      const fill = style === "area" || (style === "auto" && c.fill);
      return {
        type: "line",
        name: this.label(d),
        yAxisIndex: axis,
        data: pts,
        showSymbol: false,
        symbolSize: 8,
        smooth: c.smooth && !step ? 0.25 : false,
        smoothMonotone: "x",
        step: step ? "end" : undefined,
        sampling: "lttb",
        stack: c.stacked ? `lines${axis}` : undefined,
        lineStyle: { color: col, width: 2.2, type: d.dashed ? "dashed" : "solid" },
        itemStyle: { color: col },
        areaStyle: fill
          ? {
              color: new echarts.graphic.LinearGradient(0, d.invert ? 1 : 0, 0, d.invert ? 0 : 1, [
                {
                  offset: 0,
                  color: withAlpha(col, (this.dark ? 0.34 : 0.26) * (shown.length > 2 ? 0.6 : 1)),
                },
                { offset: 1, color: withAlpha(col, 0.02) },
              ]),
            }
          : undefined,
        emphasis: { disabled: true },
        animation: c.animate,
      };
    });

    const guides = items<Guide & { entity?: string }>(c.lines).filter((g) =>
      Number.isFinite(g.value),
    );
    if (guides.length && series.length)
      (series[0] as { markLine?: unknown }).markLine = {
        silent: true,
        symbol: "none",
        animation: false,
        data: guides.map((g) => ({
          yAxis: g.value,
          lineStyle: {
            color: computed(this, this.color(g.color, "var(--ir-soft)")),
            type: [5, 5],
            width: 1.5,
          },
          label: {
            formatter: g.label ?? "",
            position: "insideStartTop",
            color: ink,
            fontFamily: font,
            fontSize: 12,
          },
        })),
      };

    const long = span.until - span.start > 2 * 86400_000;
    const axisText = { color: soft, fontFamily: font, fontSize: 12.5 };
    return {
      animation: c.animate,
      animationDuration: 500,
      animationDurationUpdate: 300,
      textStyle: { fontFamily: font },
      grid: {
        top: c.value_axis ? (units.some(Boolean) ? 26 : 12) : 8,
        left: 4,
        right: units.length > 1 || !c.value_axis ? 4 : 10,
        bottom: c.time_axis ? 4 : 6,
        outerBoundsMode: "same",
        outerBoundsContain: "axisLabel",
      },
      xAxis: {
        type: "time",
        min: span.start,
        max: bars.length && long ? spanEnd(now) : span.until,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        splitNumber: wide ? 6 : 3,
        axisLabel: {
          show: c.time_axis,
          ...axisText,
          hideOverlap: true,
          formatter: (t: number) =>
            long
              ? formatDay(
                  hass,
                  t,
                  this.range === "1y" ? { month: "short" } : { day: "numeric", month: "short" },
                )
              : isMidnight(t)
                ? formatDay(hass, t, { weekday: "short" })
                : formatHour(hass, t),
        },
      },
      yAxis: (units.length ? units : [""]).map((unit, i) => ({
        type: "value" as const,
        name: c.value_axis ? unit : "",
        nameGap: 10,
        nameTextStyle: { ...axisText, align: i ? ("right" as const) : ("left" as const) },
        scale: !c.from_zero && !bars.length,
        min: i ? undefined : c.min,
        max: i ? undefined : c.max,
        splitNumber: 4,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: c.grid_lines && !i, lineStyle: { color: rule } },
        axisLabel: {
          show: c.value_axis,
          ...axisText,
          formatter: (v: number) =>
            formatNumber(hass, v, Number.isInteger(v) ? 0 : autoDecimals(v)),
        },
      })),
      dataZoom: c.zoom ? [{ type: "inside", filterMode: "none" }] : undefined,
      tooltip: c.tooltip
        ? {
            trigger: "axis",
            confine: true,
            axisPointer: { type: "line", lineStyle: { color: soft, width: 1 } },
            backgroundColor: withAlpha(computed(this, "var(--ir-tint)"), 0.95),
            borderColor: rule,
            borderRadius: 12,
            padding: [8, 12],
            textStyle: { color: ink, fontFamily: font, fontSize: 13.5 },
            formatter: (p: unknown) =>
              this.tip(
                p,
                shown.map(({ d }) => d),
                barPeriod,
              ),
          }
        : undefined,
      series,
    };
  }

  private barWidth(width: number, span: { start: number; until: number }, n: number, slot: number) {
    const slots = Math.max(1, (span.until - span.start) / slot);
    const each = ((width - 50) / slots) * 0.72;
    return Math.max(2, Math.min(22, this.config.stacked ? each : each / Math.max(1, n)));
  }

  private tip(raw: unknown, shown: Loaded[], period: Period): string {
    const list = (Array.isArray(raw) ? raw : [raw]) as {
      seriesIndex: number;
      color: string;
      value: Point;
    }[];
    if (!list.length) return "";
    const first = shown[list[0].seriesIndex];
    if (!first) return "";
    let t = list[0].value[0];
    if (first.bar) t -= PERIOD_MS[period] / 2;
    const per = first.bar ? period : first.period;
    const when =
      per === "month"
        ? formatDay(this.hass, t, { month: "long", year: "numeric" })
        : per === "day"
          ? formatDay(this.hass, t)
          : `${formatDay(this.hass, t, { weekday: "short" })} ${formatTime(this.hass, t)}`;
    const rows = list.map((p) => {
      const d = shown[p.seriesIndex];
      const v = p.value[1] * (d.invert ? -1 : 1);
      return `<div style="display:flex;gap:8px;align-items:center"><i style="width:12px;height:4px;border-radius:2px;background:${esc(p.color)}"></i><span>${esc(this.label(d))}</span><b style="margin-left:auto;padding-left:12px">${esc(withUnit(numberParts(this.hass, v, this.unit(d), d.decimals)))}</b></div>`;
    });
    return `<div style="opacity:.8;margin-bottom:2px">${esc(when)}</div>${rows.join("")}`;
  }

  private isHidden = (i: Item): boolean => this.hidden_.has(`${i.entity}|${i.attribute ?? ""}`);

  private toggle(i: Item): void {
    const key = `${i.entity}|${i.attribute ?? ""}`;
    const next = new Set(this.hidden_);
    if (!next.delete(key)) next.add(key);
    this.hidden_ = next;
  }

  /** In the legend: the state now, or for a meter what was added in the time shown. */
  private legendValue(i: Item): string {
    const d = this.data?.find((x) => x.entity === i.entity && x.attribute === i.attribute);
    if (d?.meter) {
      const sum = d.points.reduce((t, p) => t + p[1], 0) * this.factor(i);
      return withUnit(numberParts(this.hass, sum, this.unit(i), i.decimals));
    }
    const v = readValue(this.hass, i.entity, i);
    if (v.num !== undefined && i.scale !== undefined) {
      const raw = i.attribute ? v.num : Number(this.hass?.states[i.entity]?.state);
      return withUnit(numberParts(this.hass, raw * i.scale, this.unit(i), i.decimals));
    }
    return withUnit(v);
  }

  protected body(): unknown {
    const c = this.config;
    if (!this.list.length) return this.note("Add an entity to this graph.");
    const lost = this.list.filter((i) => this.hass && !this.hass.states[i.entity]);
    const empty = this.data && !this.data.some((d) => d.points.length);
    return html`
      ${
        c.range_buttons && c.ranges.length > 1
          ? html`<div class="seg" role="group" aria-label="Time shown">
              ${c.ranges
                .filter((r) => r in RANGES)
                .map(
                  (r) =>
                    html`<button aria-pressed=${r === this.range} @click=${() => (this.range = r)}>
                      ${RANGES[r].label}
                    </button>`,
                )}
            </div>`
          : nothing
      }
      ${lost.length ? this.note(`Not found: ${lost.map((i) => i.entity).join(", ")}`) : nothing}
      <div class="wrap" style=${c.height ? `height:${c.height}px;flex:none` : ""}>
        <div
          class="plot"
          role="img"
          aria-label=${`Graph of ${this.list.map(this.label).join(", ")}`}
        ></div>
        ${this.failed || empty ? html`<span class="empty soft">${this.failed ?? "No values in this time."}</span>` : nothing}
      </div>
      ${
        c.legend
          ? html`<div class="key">
              ${this.list.map(
                (i, n) =>
                  html`<button
                    aria-pressed=${!this.isHidden(i)}
                    style="--c:${this.hue(i, n)}"
                    @click=${() => this.toggle(i)}
                  >
                    <i></i><span class="one">${this.label(i)}</span>
                    ${c.current_values ? html`<b class="num">${this.legendValue(i)}</b>` : nothing}
                  </button>`,
              )}
            </div>`
          : nothing
      }
    `;
  }

  getCardSize(): number {
    return 6;
  }

  static styles = [
    shell,
    css`
      .wrap {
        position: relative;
        flex: 1 1 230px;
        min-height: 90px;
      }
      .plot {
        position: absolute;
        inset: 0;
        touch-action: pan-y;
      }
      .empty {
        position: absolute;
        inset: 0;
        display: grid;
        place-content: center;
        pointer-events: none;
      }
      .key {
        display: flex;
        flex-wrap: wrap;
        gap: 2px 6px;
        margin: 0 -8px -6px;
      }
      .key button {
        display: flex;
        align-items: center;
        gap: 8px;
        max-width: 100%;
        min-height: 36px;
        padding: 0 8px;
        border-radius: 10px;
        font-size: 14px;
      }
      .key i {
        flex: none;
        width: 14px;
        height: 4px;
        border-radius: 2px;
        background: var(--c);
      }
      .key span {
        color: var(--ir-soft);
      }
      .key b {
        font-weight: 600;
        white-space: nowrap;
      }
      .key [aria-pressed="false"] {
        opacity: 0.5;
        text-decoration: line-through;
      }
    `,
  ];
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const isMidnight = (t: number): boolean => {
  const d = new Date(t);
  return !d.getHours() && !d.getMinutes();
};

const spanEnd = (now: number): number => new Date(now).setHours(24, 0, 0, 0);

const numericOnly = (s: unknown): boolean | undefined =>
  s === undefined
    ? undefined
    : Number.isFinite(Number(s)) || s === "unavailable" || s === "unknown";
