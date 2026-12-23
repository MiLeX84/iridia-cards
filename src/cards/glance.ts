import { css, html, nothing } from "lit";
import { canTap, tappable, type Tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { formatDay, formatTime, judged, readValue } from "../core/format";
import { domainOf, isUnavailable, nameOf, pick, type Hass } from "../core/ha";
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
  text,
  type Options,
} from "../core/options";
import { iconOf, matchRule, whenOptions, type Rule } from "../core/tone";
import {
  entitiesOf,
  fillText,
  showValue,
  templatesOf,
  valueOptions,
  type ValueItem,
} from "../core/value";

interface Item extends Tappable, ValueItem {
  entity?: string;
  name?: string;
  icon?: string;
  color?: string;
}

export interface Alert extends Tappable {
  entity: string;
  entities?: string[];
  name?: string;
  icon?: string;
  color?: string;
  above?: number;
  below?: number;
  state?: Rule["state"];
  state_not?: Rule["state_not"];
  level?: Level | "auto";
  /** Written before there were levels; the same as `level: critical`. */
  important?: boolean;
}

interface Config extends BaseConfig {
  values?: (Item | string)[];
  alerts?: (Alert | string)[];
  all_good?: string;
  sort_alerts: "level" | "list" | "newest";
  greeting: boolean;
  clock: boolean;
  date: boolean;
  icons: boolean;
}

const itemOptions: Options = [
  entity("entity", "Entity"),
  text("name", "Name"),
  icon(),
  colour(),
  ...valueOptions,
  action("tap_action", "Tap"),
  action("hold_action", "Hold"),
];

const alertOptions: Options = [
  entity("entity", "Entity"),
  {
    name: "entities",
    label: "Or: the same check on more entities",
    selector: { entity: { multiple: true } },
  },
  text("name", "Text", {
    help: "{value} is the value, {name} an attribute of that name, {entity} the name of the entity.",
  }),
  icon(),
  colour(),
  ...whenOptions.map((o) => ({
    ...o,
    label: `Shows ${o.label.replace("Or: ", "at ").toLowerCase()}`,
  })),
  choice(
    "level",
    "Level",
    [
      ["auto", "Automatic (by the kind of sensor)"],
      ["critical", "Critical"],
      ["warning", "Warning"],
      ["info", "Info"],
    ],
    "auto",
    {
      help: "Sets the order and the colour. Critical also shows when the entity is offline. Automatic: smoke, gas and leaks are critical, the rest are warnings.",
    },
  ),
  action("tap_action", "Tap"),
];

const LEVELS = ["critical", "warning", "info"] as const;
export type Level = (typeof LEVELS)[number];
const LEVEL_COLOR: Record<Level, string> = {
  critical: "var(--ir-alert)",
  warning: "var(--ir-warn)",
  info: "var(--ir-cool)",
};
const DANGER = new Set(["smoke", "gas", "carbon_monoxide", "moisture", "safety"]);

/** Home Assistant has no level for a sensor, so it comes from the card or the kind of sensor. */
export function levelOf(hass: Hass | undefined, a: Alert): Level {
  if (a.level && a.level !== "auto") return a.level;
  const e = hass?.states[a.entity];
  const danger =
    domainOf(a.entity) === "binary_sensor" && DANGER.has(String(e?.attributes.device_class));
  return a.important || danger ? "critical" : "warning";
}

/** Alerts that are equal keep the order of the list. */
export function sortAlerts(hass: Hass | undefined, list: Alert[], by: Config["sort_alerts"]) {
  if (by === "list") return list;
  const since = (a: Alert) => Date.parse(hass?.states[a.entity]?.last_changed ?? "") || 0;
  const rank = (a: Alert) => LEVELS.indexOf(levelOf(hass, a));
  return [...list].sort((a, b) => (by === "newest" ? since(b) - since(a) : rank(a) - rank(b)));
}

const ALARM = new Set(["on", "open", "unlocked", "problem", "triggered", "jammed", "home"]);

export function greeting(hour: number, name?: string): string {
  const part =
    hour < 5
      ? "Good night"
      : hour < 12
        ? "Good morning"
        : hour < 18
          ? "Good afternoon"
          : "Good evening";
  return name ? `${part}, ${name}` : part;
}

export class IridiaGlance extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-glance",
    name: "Iridia Glance",
    description:
      "A page title or greeting, a few key values, and alerts that only show when they matter.",
    options: [
      text("title", "Title", { help: "Empty: a greeting for the time of day." }),
      list("values", "Values", itemOptions, "entity", { subtitle: "name" }),
      list("alerts", "Alerts", alertOptions, "entity", { subtitle: "name" }),
      choice(
        "sort_alerts",
        "Order of the alerts",
        [
          ["level", "By level, most serious first"],
          ["list", "My own order, as in the list"],
          ["newest", "Newest first"],
        ],
        "level",
      ),
      text("all_good", "Text without alerts", { help: "For example: All is well." }),
      flag("greeting", "Greeting", true, "Used when there is no title."),
      flag("clock", "Clock", false),
      flag("date", "Date", false),
      flag("icons", "Icons", false),
      ...commonOptions.filter((o) => o.name !== "show_icon"),
      ...tapOptions,
    ],
    stub: (hass) => ({
      date: true,
      values: pick(hass, 3, (e) => e.attributes.state_class === "measurement" && !isUnavailable(e)),
    }),
    grid: { columns: "full", rows: "auto", min_columns: 6 },
  };

  private values: Item[] = [];
  private alerts: Alert[] = [];
  private timer?: ReturnType<typeof setTimeout>;

  protected configured(): void {
    this.values = items<Item>(this.config.values);
    this.alerts = items<Alert>(this.config.alerts).flatMap((a) =>
      (a.entities ?? [a.entity]).map((entity) => ({ ...a, entity })),
    );
  }

  protected watched(): (string | undefined)[] {
    return [...this.values.flatMap(entitiesOf), ...this.alerts.map((a) => a.entity)];
  }

  protected templates(): string[] {
    return this.values.flatMap(templatesOf);
  }

  connectedCallback(): void {
    super.connectedCallback();
    const tick = () => {
      this.requestUpdate();
      // On the minute, so the clock is never behind.
      this.timer = setTimeout(tick, 60_050 - (Date.now() % 60_000));
    };
    this.timer = setTimeout(tick, 60_050 - (Date.now() % 60_000));
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.timer);
  }

  /** The title is part of the body here, so the bar is only for the pop-out button. */
  protected heading(): string | undefined {
    return undefined;
  }

  private shows(a: Alert): boolean {
    const e = this.hass?.states[a.entity];
    if (isUnavailable(e) || !e) return (a.level === "critical" || !!a.important) && !!this.hass;
    const { above, below, state, state_not } = a;
    if ([above, below, state, state_not].some((x) => x !== undefined))
      return !!matchRule(
        [{ above, below, state, state_not }],
        judged(readValue(this.hass, a.entity), e.state),
      );
    return ALARM.has(e.state);
  }

  protected body(): unknown {
    const c = this.config;
    const now = new Date();
    const title =
      c.title ?? (c.greeting ? greeting(now.getHours(), this.hass?.user?.name?.split(" ")[0]) : "");
    const under = [
      c.clock ? formatTime(this.hass, now) : "",
      c.date ? formatDay(this.hass, now, { weekday: "long", day: "numeric", month: "long" }) : "",
    ].filter(Boolean);
    const alerts = sortAlerts(
      this.hass,
      this.alerts.filter((a) => this.shows(a)),
      c.sort_alerts,
    );
    return html`<div class="gl">
      ${
        c.header && (title || under.length)
          ? html`<div class="ti">
              ${title ? html`<h2>${title}</h2>` : nothing}
              ${under.length ? html`<span class="soft num">${under.join(" · ")}</span>` : nothing}
            </div>`
          : nothing
      }
      ${this.values.map((i) => this.value(i))}
      ${
        alerts.length
          ? html`<div class="chips">${alerts.map((a) => this.chip(a))}</div>`
          : this.alerts.length && c.all_good
            ? html`<span class="good"
                ><ha-icon .icon=${"mdi:check-circle"}></ha-icon>${c.all_good}</span
              >`
            : nothing
      }
    </div>`;
  }

  private value(i: Item) {
    const v = showValue(this.hass, i, this.rendered);
    const { rule } = v;
    const col = v.color;
    const item = tappable(i);
    return html`<button class="n" ?disabled=${!canTap(item)} ${this.press(item)}>
      <span class="soft">
        ${
          this.config.icons
            ? html`<ha-icon
                style=${
                  (col ? `color:${this.color(col)};` : "") +
                  (v.turn === undefined ? "" : `rotate:${v.turn}deg`)
                }
                .icon=${v.icon ?? iconOf(this.hass, i.entity)}
              ></ha-icon>`
            : nothing
        }${i.name ?? (i.entity ? nameOf(this.hass, i.entity) : "")}
      </span>
      <span
        class="big ${v.old ? "old" : ""}"
        style=${col && (rule?.color || !this.config.icons) ? `color:${this.color(col)}` : ""}
        >${rule?.label ?? v.text}${v.unit && !rule?.label ? html`<small>${v.unit}</small>` : nothing}</span
      >
      ${
        v.note
          ? html`<span class="soft" style=${v.noteColor ? `color:${this.color(v.noteColor)}` : ""}
              >${v.note}</span
            >`
          : nothing
      }
    </button>`;
  }

  private chip(a: Alert) {
    const name = nameOf(this.hass, a.entity);
    const words = (a.name ?? "{entity}: {value}").replaceAll("{entity}", name);
    const offline = isUnavailable(this.hass?.states[a.entity]);
    const label = offline ? `${name} is offline` : fillText(this.hass, words, a.entity);
    const item = tappable(a);
    return html`<button
      class="chip"
      style=${`--c:${a.color ? this.color(a.color) : LEVEL_COLOR[levelOf(this.hass, a)]}`}
      ?disabled=${!canTap(item)}
      ${this.press(item)}
    >
      <ha-icon .icon=${a.icon ?? iconOf(this.hass, a.entity)}></ha-icon>${label}
    </button>`;
  }

  getCardSize(): number {
    return 2;
  }

  static styles = [
    shell,
    css`
      .gl {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px 34px;
      }
      .ti {
        margin-inline-end: auto;
      }
      h2 {
        margin: 0;
        font-size: clamp(24px, 4cqw, 32px);
        font-weight: 700;
        line-height: 1.15;
      }
      .n {
        display: grid;
        gap: 1px;
        border-radius: 10px;
      }
      .n .soft {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .n ha-icon {
        --mdc-icon-size: 18px;
      }
      .big {
        font-size: 25px;
      }
      .old {
        opacity: 0.6;
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .chip {
        --c: var(--ir-warn);
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 44px;
        padding: 0 16px;
        border-radius: 22px;
        background: color-mix(in srgb, var(--c) 24%, transparent);
        border: 1px solid color-mix(in srgb, var(--c) 60%, transparent);
      }
      .good {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        color: var(--ir-ok);
        font-weight: 500;
      }
      @container (max-width: 480px) {
        .gl {
          gap: 12px 26px;
        }
        .ti {
          flex-basis: 100%;
        }
      }
    `,
  ];
}
