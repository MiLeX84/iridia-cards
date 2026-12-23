import { css, html, nothing } from "lit";
import { canTap, type Gesture, type Tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { atMost, shell } from "../core/looks";
import { domainOf, nameOf, pick } from "../core/ha";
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
import { canRun, canToggle, iconOf, isActive } from "../core/tone";

interface Button extends Tappable {
  name?: string;
  icon?: string;
  color?: string;
  confirm?: boolean;
  entity?: string;
}

interface Config extends BaseConfig {
  buttons: (Button | string)[];
  shape: "wide" | "tall" | "round";
  columns?: number;
  icons: boolean;
  names: boolean;
}

const buttonOptions: Options = [
  text("name", "Name"),
  icon(),
  colour(),
  entity("entity", "Entity", undefined, { help: "Lights the button while this is on." }),
  action("tap_action", "Tap"),
  action("hold_action", "Hold"),
  action("double_tap_action", "Double tap"),
  { ...flag("confirm", "Second tap to confirm", false), section: "content" },
];

export class IridiaButtons extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-buttons",
    name: "Iridia Buttons",
    description: "Buttons for scenes, scripts, pages and pop-ups.",
    options: [
      ...headOptions,
      list("buttons", "Buttons", buttonOptions, "name", { required: true, subtitle: "entity" }),
      choice(
        "shape",
        "Shape",
        [
          ["wide", "Wide"],
          ["tall", "Icon on top"],
          ["round", "Round"],
        ],
        "wide",
      ),
      number("columns", "Columns", 1, 12, {
        help: "At most this many; fewer on a narrow screen. Empty: as many as fit.",
      }),
      flag("icons", "Icons", true),
      flag("names", "Names", true),
      ...commonOptions,
      ...tapOptions,
    ],
    stub: (hass) => ({
      buttons: pick(hass, 3, (e) =>
        ["scene", "script", "light", "switch"].includes(domainOf(e.entity_id)),
      ).map((entity) => ({ entity })),
    }),
    suggest: (_h, id) => (canRun(id) ? { buttons: [{ entity: id }] } : null),
    grid: { columns: 6, rows: "auto", min_columns: 2 },
  };

  static properties = { ...IridiaCard.properties, armed: { state: true }, done: { state: true } };

  private armed?: Tappable;
  /** Just ran; shows a tick for a moment. */
  private done?: Tappable;
  private timer?: ReturnType<typeof setTimeout>;
  private list: Button[] = [];

  protected configured(): void {
    this.list = items<Button>(this.config.buttons).map((b) => this.withTap(b));
    this.armed = undefined;
  }

  /** A button with only an entity runs or toggles it. */
  private withTap(b: Button): Button {
    if (b.tap_action || !b.entity) return b;
    const d = domainOf(b.entity);
    const run = d === "scene" || d === "script" ? "turn_on" : "press";
    return {
      ...b,
      tap_action: canRun(b.entity)
        ? {
            action: "perform-action",
            perform_action: `${d}.${run}`,
            target: { entity_id: b.entity },
          }
        : { action: canToggle(b.entity) ? "toggle" : "more-info" },
    };
  }

  protected watched(): (string | undefined)[] {
    return this.list.map((b) => b.entity);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.timer);
    this.armed = undefined;
  }

  protected act(item: Button, g: Gesture): void {
    clearTimeout(this.timer);
    if (g === "tap" && item.confirm && this.armed !== item) {
      this.armed = item;
      this.timer = setTimeout(() => (this.armed = undefined), 4000);
      return;
    }
    this.armed = undefined;
    // A scene has no state to show, so the button itself says that it ran.
    if (g === "tap" && item.entity && canRun(item.entity)) {
      this.done = item;
      this.timer = setTimeout(() => (this.done = undefined), 1500);
    }
    super.act(item, g);
  }

  protected body(): unknown {
    const c = this.config;
    if (!this.list.length) return this.note("Add a button to this card.");
    return html`<div
      class="list ${c.shape}"
      style=${atMost(c.columns, c.shape === "wide" ? 128 : 44)}
    >
      ${this.list.map((b) => {
        const on = b.entity ? isActive(this.hass?.states[b.entity]) : false;
        const name = b.name ?? (b.entity ? nameOf(this.hass, b.entity) : "Button");
        const armed = this.armed === b;
        const ic =
          this.done === b
            ? "mdi:check"
            : (b.icon ?? (b.entity ? iconOf(this.hass, b.entity) : "mdi:gesture-tap"));
        return html`<button
          class="b ${on ? "on" : ""} ${armed ? "arm" : ""}"
          style=${b.color ? `--ir-accent:${this.color(b.color)}` : ""}
          aria-label=${armed ? `${name}: tap again` : name}
          aria-pressed=${b.entity && canToggle(b.entity) ? on : nothing}
          ?disabled=${!canTap(b)}
          ${this.press(b)}
        >
          ${c.icons ? html`<span class="ic"><ha-icon .icon=${ic}></ha-icon></span>` : nothing}
          ${c.names ? html`<span class="n">${armed ? "Tap again" : name}</span>` : nothing}
        </button>`;
      })}
    </div>`;
  }

  getCardSize(): number {
    return 1 + Math.ceil(this.list.length / 3);
  }

  static styles = [
    shell,
    css`
      .list {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr));
        gap: 10px;
      }
      .tall,
      .round {
        grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
      }
      .b {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 58px;
        padding: 8px 15px;
        border-radius: var(--ir-inner);
        background: var(--ir-track);
        /* Again, for a button with its own colour. */
        --ir-accent-text: var(--ir-accent);
        font-weight: 600;
        line-height: 1.2;
        transition:
          background 0.2s,
          scale 0.12s;
      }
      :host([light]) .b {
        --ir-accent-text: color-mix(in srgb, var(--ir-accent) 45%, #10262e);
      }
      .b:active {
        scale: 0.97;
      }
      .ic {
        display: grid;
        place-items: center;
        color: var(--ir-accent-text);
      }
      .n {
        overflow-wrap: anywhere;
      }
      .on {
        background: var(--ir-accent);
        color: var(--ir-on-accent);
      }
      .arm {
        background: var(--ir-warn);
        color: var(--ir-on-accent);
      }
      :is(.on, .arm) .ic {
        color: inherit;
      }
      .tall .b {
        flex-direction: column;
        justify-content: center;
        gap: 6px;
        min-height: 84px;
        padding: 10px 6px;
        text-align: center;
        font-size: 14px;
      }
      .round .b {
        flex-direction: column;
        gap: 6px;
        padding: 0;
        background: none;
        color: var(--ir-ink);
        text-align: center;
        font-size: 13.5px;
        font-weight: 500;
      }
      .round .ic {
        width: 58px;
        height: 58px;
        border-radius: 50%;
        background: var(--ir-track);
      }
      .round .on .ic {
        background: var(--ir-accent);
        color: var(--ir-on-accent);
      }
      .round .arm .ic {
        background: var(--ir-warn);
        color: var(--ir-on-accent);
      }
      @media (prefers-reduced-motion: reduce) {
        .b {
          transition: none;
        }
      }
    `,
  ];
}
