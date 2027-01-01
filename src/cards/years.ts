import { css, html, nothing } from "lit";
import {
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { formatDay, numberParts, shownUnit, unitFactor, withUnit } from "../core/format";
import { nameOf, type Hass } from "../core/ha";
import { LoadingCard } from "../core/loading";
import { shell } from "../core/looks";
import { colour, entity, flag, items, list, number, text, type Options } from "../core/options";
import { loadStatistics, type Point } from "../core/series";

interface Column {
  entity: string;
  name?: string;
  unit?: string;
  decimals?: number;
}

interface Config extends BaseConfig {
  entities?: (string | Column)[];
  bars: boolean;
  years: boolean;
  download: boolean;
  color: string;
}

type Amounts = (number | undefined)[];
export interface Month {
  /** 0 is January. */
  month: number;
  values: Amounts;
}
export interface Year {
  year: number;
  months: Month[];
  total: Amounts;
}

const add = (all: Amounts[], width: number): Amounts =>
  Array.from({ length: width }, (_, i) =>
    all.reduce<number | undefined>(
      (t, v) => (v[i] === undefined ? t : (t ?? 0) + v[i]!),
      undefined,
    ),
  );

/**
 * Puts what each meter counted per month together per year, from the first month with data
 * to this one. `columns`: for each meter its months, as [beginning, amount].
 */
export function byYear(columns: Point[][], now = Date.now()): Year[] {
  const found = new Map<number, Amounts>();
  // The middle of the month, so another time zone never makes it the month before
  const key = (t: number): number => {
    const d = new Date(t);
    return d.getFullYear() * 12 + d.getMonth();
  };
  columns.forEach((points, i) => {
    for (const [t, v] of points) {
      const k = key(t + 15 * 86_400_000);
      const row = found.get(k) ?? columns.map(() => undefined);
      row[i] = (row[i] ?? 0) + v;
      found.set(k, row);
    }
  });
  if (!found.size) return [];
  const last = key(now);
  const years: Year[] = [];
  for (let k = Math.min(...found.keys()); k <= last; k++) {
    const year = Math.floor(k / 12);
    if (years.at(-1)?.year !== year) years.push({ year, months: [], total: [] });
    years
      .at(-1)!
      .months.push({ month: k % 12, values: found.get(k) ?? columns.map(() => undefined) });
  }
  for (const y of years)
    y.total = add(
      y.months.map((m) => m.values),
      columns.length,
    );
  return years;
}

/**
 * The months to show for a year. Every year gets as many lines as the longest one, so that the
 * card keeps its height, and its place on the page, when another year is chosen. The lines added
 * are the months after it, or before it once December is reached.
 */
export function linesOf(year: Year, all: Year[]): Month[] {
  const lines = [...year.months];
  const wanted = Math.max(...all.map((y) => y.months.length));
  const none = (month: number): Month => ({ month, values: year.total.map(() => undefined) });
  while (lines.length < wanted) {
    const last = lines.at(-1)!.month;
    if (last < 11) lines.push(none(last + 1));
    else lines.unshift(none(lines[0].month - 1));
  }
  return lines;
}

/** All years as a table for a spreadsheet, with a line for each month. */
export function csvOf(years: Year[], names: string[]): string {
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const row = (when: string, v: Amounts) =>
    [when, ...v.map((n) => (n === undefined ? "" : n.toFixed(2)))].join(",");
  return [
    ["Month", ...names].map(cell).join(","),
    ...years.flatMap((y) => [
      ...y.months.map((m) => row(`${y.year}-${String(m.month + 1).padStart(2, "0")}`, m.values)),
      row(`${y.year} total`, y.total),
    ]),
  ].join("\r\n");
}

const columnOptions: Options = [
  entity("entity", "Meter", ["sensor"], {
    required: true,
    help: "Something that counts up: energy, money, water.",
  }),
  text("name", "Name"),
  text("unit", "Unit"),
  number("decimals", "Decimals", 0, 4),
];

export class IridiaYears extends LoadingCard<Config> {
  static info: CardInfo = {
    type: "iridia-years",
    name: "Iridia Months and Years",
    description:
      "What meters counted each month, with a total for each year, as far back as it goes.",
    options: [
      ...headOptions,
      list("entities", "Meters", columnOptions, "entity", {
        subtitle: "name",
        section: "content",
        help: "Each meter is a column. One for the energy and one for the money, for example.",
      }),
      flag("bars", "Bars", true, "They show the first meter."),
      flag("years", "Years to choose from", true),
      flag("download", "Download button", true, "Saves all months and years as a table (CSV)."),
      ...commonOptions,
      { ...colour(), section: "look", default: "indigo" },
      ...tapOptions,
    ],
    stub: (hass?: Hass) => ({
      title: "Months and years",
      entities: Object.values(hass?.states ?? {})
        .filter((e) => e.attributes.device_class === "energy" && e.attributes.state_class)
        .slice(0, 1)
        .map((e) => ({ entity: e.entity_id })),
    }),
    grid: { columns: 12, rows: "auto", min_columns: 4 },
  };

  static properties = {
    ...LoadingCard.properties,
    found: { state: true },
    chosen: { state: true },
  };

  private columns: Column[] = [];
  private found?: Year[];
  private chosen?: number;

  protected configured(): void {
    this.columns = items<Column>(this.config.entities).filter((c) => c.entity);
  }

  protected watched(): string[] {
    return [];
  }

  protected defaultIcon(): string {
    return "mdi:calendar-month";
  }

  protected wanted(): string {
    return JSON.stringify(this.columns);
  }

  private unit(c: Column): string {
    return shownUnit(this.hass?.states[c.entity]?.attributes.unit_of_measurement, c.unit);
  }

  protected async fetch(): Promise<() => void> {
    const hass = this.hass!;
    const now = Date.now();
    const all = await loadStatistics(
      hass,
      this.columns.map((c) => ({ entity: c.entity, meter: true })),
      { start: Date.UTC(2000, 0, 1), end: now, until: now },
      "month",
    );
    const scaled = this.columns.map((c, i) => {
      const each = unitFactor(hass.states[c.entity]?.attributes.unit_of_measurement, this.unit(c));
      return (all[i] ?? []).map(([t, v]): Point => [t, v * each]);
    });
    return () => {
      this.found = byYear(scaled, now);
    };
  }

  /** The one that was tapped, else the last one in which something was counted. */
  private get year(): Year | undefined {
    const all = this.found ?? [];
    return (
      all.find((y) => y.year === this.chosen) ??
      [...all].reverse().find((y) => y.total.some(Boolean)) ??
      all.at(-1)
    );
  }

  private amount(c: Column, n: number | undefined): string {
    if (n === undefined) return "–";
    return withUnit(numberParts(this.hass, n, this.unit(c), c.decimals));
  }

  private nameOf(c: Column): string {
    return c.name ?? nameOf(this.hass, c.entity);
  }

  private save = (): void => {
    const names = this.columns.map((c) => `${this.nameOf(c)} (${this.unit(c)})`);
    // The mark at the beginning tells Excel that it is UTF-8
    const blob = new Blob(["\ufeff" + csvOf(this.found ?? [], names)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(this.config.title ?? "months and years").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };

  protected extra(): unknown {
    return this.config.download && this.found?.length
      ? html`<button
          class="save"
          aria-label="Download as a table"
          title="Download as a table"
          @click=${this.save}
        >
          <ha-icon icon="mdi:download"></ha-icon>
        </button>`
      : nothing;
  }

  protected body(): unknown {
    const c = this.config;
    const { columns, year } = this;
    if (!columns.length) return this.note("Choose at least one meter.");
    if (!year)
      return this.note(
        this.failed
          ? "The history could not be loaded."
          : this.found
            ? "Nothing was counted yet."
            : "Loading…",
      );
    const top = Math.max(0, ...year.months.map((m) => m.values[0] ?? 0)) || 1;
    const now = new Date();
    const numbers = (v: Amounts) =>
      columns.map((x, i) => html`<td class="num">${this.amount(x, v[i])}</td>`);
    return html`
      ${c.years && this.found!.length > 1 ? this.chooser(year) : nothing}
      <table style="--c:${this.color(c.color)}">
        <thead>
          <tr>
            <th scope="col">${year.year}</th>
            ${c.bars ? html`<td class="bar"></td>` : nothing}
            ${columns.map((x) => html`<th scope="col" class="num">${this.nameOf(x)}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${linesOf(year, this.found!).map((m) => {
            const open = year.year === now.getFullYear() && m.month === now.getMonth();
            const part = Math.max(0, ((m.values[0] ?? 0) / top) * 100);
            return html`<tr class=${m.values.some((v) => v !== undefined) || open ? "" : "none"}>
              <th scope="row">
                ${formatDay(this.hass, new Date(year.year, m.month, 15), { month: "long" })}${
                  open ? html`<small>so far</small>` : nothing
                }
              </th>
              ${
                c.bars
                  ? html`<td class="bar"><i style="width:${part.toFixed(1)}%"></i></td>`
                  : nothing
              }
              ${numbers(m.values)}
            </tr>`;
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            ${c.bars ? html`<td class="bar"></td>` : nothing} ${numbers(year.total)}
          </tr>
        </tfoot>
      </table>
    `;
  }

  private chooser(year: Year) {
    return html`<div class="years" role="group" aria-label="Year">
      ${this.found!.map(
        (y) =>
          html`<button aria-pressed=${y === year} @click=${() => (this.chosen = y.year)}>
            <b>${y.year}</b>
            <span class="num"
              >${this.columns.map((x, i) => html`<em>${this.amount(x, y.total[i])}</em>`)}</span
            >
          </button>`,
      )}
    </div>`;
  }

  getCardSize(): number {
    return 3 + Math.ceil((this.year?.months.length ?? 12) * 0.6);
  }

  static styles = [
    shell,
    css`
      .save {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        margin: -6px -8px -6px 0;
        border-radius: 50%;
        color: var(--ir-soft);
      }
      .save:hover {
        color: var(--ir-ink);
      }
      .save ha-icon {
        --mdc-icon-size: 21px;
      }
      .years {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .years button {
        flex: 1 1 96px;
        max-width: 260px;
        display: flex;
        flex-direction: column;
        gap: 1px;
        padding: 9px 12px;
        text-align: start;
        border-radius: 14px;
        border: 1px solid color-mix(in srgb, var(--ir-ink) 12%, transparent);
        background: color-mix(in srgb, var(--ir-ink) 5%, transparent);
        color: var(--ir-soft);
      }
      .years button[aria-pressed="true"] {
        border-color: color-mix(in srgb, var(--ir-ink) 50%, transparent);
        background: color-mix(in srgb, var(--ir-ink) 13%, transparent);
      }
      .years b {
        font-size: 15px;
        color: var(--ir-ink);
      }
      .years span {
        display: flex;
        flex-wrap: wrap;
        gap: 0 10px;
        font-size: 13px;
      }
      em {
        font-style: normal;
        white-space: nowrap;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 15px;
      }
      th,
      td {
        padding: 7px 0;
        text-align: start;
        font-weight: 400;
      }
      td.num,
      th.num {
        text-align: end;
        padding-inline-start: 14px;
      }
      td.num {
        white-space: nowrap;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      thead th {
        padding-top: 0;
        font-size: 13px;
        color: var(--ir-soft);
      }
      tbody tr {
        border-top: 1px solid color-mix(in srgb, var(--ir-ink) 9%, transparent);
      }
      tbody tr.none {
        color: var(--ir-soft);
      }
      tbody th {
        white-space: nowrap;
      }
      tfoot tr {
        border-top: 1px solid color-mix(in srgb, var(--ir-ink) 45%, transparent);
      }
      tfoot th,
      tfoot td {
        padding-bottom: 0;
        font-weight: 700;
      }
      small {
        margin-inline-start: 7px;
        font-size: 12px;
        color: var(--ir-soft);
      }
      .bar {
        width: 42%;
        padding-inline-start: 12px;
      }
      .bar i {
        display: block;
        height: 8px;
        border-radius: 4px;
        background: var(--c);
        transition: width 0.6s cubic-bezier(0.2, 0.8, 0.2, 1);
      }
      @media (prefers-reduced-motion: reduce) {
        .bar i {
          transition: none;
        }
      }
    `,
  ];
}
