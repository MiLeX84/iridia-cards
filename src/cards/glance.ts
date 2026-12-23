import { css, html, nothing } from "lit";
import { canTap, tappable, type Tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { formatDay, formatTime, readValue } from "../core/format";
import { isUnavailable, nameOf, pick } from "../core/ha";
import { shell } from "../core/looks";
import {
  action,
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
import { iconOf, matchRule, ruleOptions, type Rule } from "../core/tone";

interface Item extends Tappable {
  entity: string;
  name?: string;
  icon?: string;
  color?: string;
  attribute?: string;
  unit?: string;
  decimals?: number;
  rules?: Rule[];
}

interface Alert extends Tappable {
  entity: string;
  name?: string;
  icon?: string;
  color?: string;
  above?: number;
  below?: number;
  state?: string;
}

interface Config extends BaseConfig {
  values?: (Item | string)[];
  alerts?: (Alert | string)[];
  all_good?: string;
  greeting: boolean;
  clock: boolean;
  date: boolean;
  icons: boolean;
}

const valueOptions: Options = [
  entity("entity", "Entity", undefined, { required: true }),
  text("name", "Name"),
  icon(),
  colour(),
  text("attribute", "Attribute"),
  text("unit", "Unit"),
  number("decimals", "Decimals", 0, 5),
  list("rules", "Colour rules", ruleOptions, "color", { subtitle: "label" }),
  action("tap_action", "Tap"),
  action("hold_action", "Hold"),
];

const alertOptions: Options = [
  entity("entity", "Entity", undefined, { required: true }),
  text("name", "Text", { help: "{value} is replaced by the value." }),
  icon(),
  colour(),
  number("above", "Shows above", -100000, 100000, { step: 0.1 }),
  number("below", "Shows below", -100000, 100000, { step: 0.1 }),
  text("state", "Shows at this state", {
    help: "Empty: shows when on, open, unlocked or a problem.",
  }),
  action("tap_action", "Tap"),
];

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
      list("values", "Values", valueOptions, "entity", { subtitle: "name" }),
      list("alerts", "Alerts", alertOptions, "entity", { subtitle: "name" }),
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
    this.alerts = items<Alert>(this.config.alerts);
  }

  protected watched(): string[] {
    return [...this.values, ...this.alerts].map((i) => i.entity);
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
    if (!e || isUnavailable(e)) return false;
    if (a.above !== undefined || a.below !== undefined || a.state !== undefined)
      return !!matchRule([{ above: a.above, below: a.below, state: a.state }], e.state);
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
    const alerts = this.alerts.filter((a) => this.shows(a));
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
    const v = readValue(this.hass, i.entity, i);
    const e = this.hass?.states[i.entity];
    const rule = matchRule(i.rules, i.attribute ? e?.attributes[i.attribute] : e?.state);
    const col = rule?.color ?? i.color;
    return html`<button class="n" ${this.press(tappable(i))}>
      <span class="soft">
        ${
          this.config.icons
            ? html`<ha-icon
                style=${i.color ? `color:${this.color(i.color)}` : ""}
                .icon=${i.icon ?? iconOf(this.hass, i.entity)}
              ></ha-icon>`
            : nothing
        }${i.name ?? nameOf(this.hass, i.entity)}
      </span>
      <span class="big" style=${col && !this.config.icons ? `color:${this.color(col)}` : ""}
        >${rule?.label ?? v.text}${v.unit && !rule?.label ? html`<small>${v.unit}</small>` : nothing}</span
      >
    </button>`;
  }

  private chip(a: Alert) {
    const v = readValue(this.hass, a.entity);
    const value = `${v.text}${v.unit ? ` ${v.unit}` : ""}`;
    const label = a.name
      ? a.name.replace("{value}", value)
      : `${nameOf(this.hass, a.entity)}: ${value}`;
    const item = tappable(a);
    return html`<button
      class="chip"
      style=${a.color ? `--c:${this.color(a.color)}` : ""}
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
