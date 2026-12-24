import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import {
  canTap,
  press,
  run,
  tappable,
  type ActionConfig,
  type Gesture,
  type Tappable,
} from "./actions";
import { brightness, color, cssSafe } from "./colors";
import type { CardConfig, Hass, Unsubscribe } from "./ha";
import { feedHass, layer } from "./layer";
import { lookOptions, lookVars, type LookConfig } from "./looks";
import {
  action,
  check,
  flag,
  icon,
  text,
  withDefaults,
  type Option,
  type Options,
} from "./options";

/** Everything the rest of the suite needs to know about a card. */
export interface CardInfo {
  type: string;
  name: string;
  description: string;
  options: Options;
  /** A config that shows something useful from the person's own entities. */
  stub(hass?: Hass): Record<string, unknown>;
  /** Ready-made beginnings that the editor offers. `keys`: what they replace. */
  starters?: { keys: string[]; list: { name: string; config: Record<string, unknown> }[] };
  /** Offered for this entity in Home Assistant's "add to dashboard" list. */
  suggest?(hass: Hass, entity: string): Record<string, unknown> | null;
  /** Width out of 12 and rows in a sections view. */
  grid?: { columns: number | "full"; rows?: number | "auto"; min_columns?: number };
}

export interface BaseConfig extends CardConfig, LookConfig, Tappable {
  title?: string;
  icon?: string;
  header: boolean;
  show_icon: boolean;
  pop_out: boolean;
  animate: boolean;
  tap_action?: ActionConfig;
}

export const headOptions: Option[] = [
  text("title", "Title", { section: "content" }),
  { ...icon(), section: "content" },
];

export const commonOptions: Option[] = [
  flag("header", "Title bar", true),
  flag("show_icon", "Icon in the title bar", true),
  flag("pop_out", "Pop-out button", false, "Lifts the card into a window that floats."),
  flag("animate", "Movement", true),
  ...lookOptions,
];

export const tapOptions: Option[] = [
  { ...action("tap_action", "Tap on the title bar"), help: "Also: popup. See the documentation." },
  action("hold_action", "Hold on the title bar"),
];

const opensPage = (a?: ActionConfig): boolean => a?.action === "navigate" || a?.action === "url";

/** Base of every card: config, look, title bar, pop-out and cheap updates. */
export abstract class IridiaCard<C extends BaseConfig = BaseConfig> extends LitElement {
  static info: CardInfo;

  static properties = {
    hass: { attribute: false },
    config: { state: true },
    preview: { type: Boolean },
    floating: { type: Boolean },
    layout: { attribute: false },
    isOut: { state: true },
    dark: { state: true },
  };

  hass?: Hass;
  preview = false;
  /** This is the floating copy of a popped-out card. */
  floating = false;
  layout?: string;
  protected config!: C;
  /** The config as the person wrote it, without defaults. */
  protected written!: CardConfig;
  protected dark = true;
  private isOut = false;
  private themeSeen?: unknown;
  private vars: string[] = [];
  /** Results of the templates, by template. */
  protected rendered: Record<string, string> = {};
  private templateSubs = new Map<string, Promise<Unsubscribe | undefined>>();

  /** Entities whose change needs a new drawing. */
  protected abstract watched(): (string | undefined)[];
  protected abstract body(): unknown;

  setConfig(config: CardConfig): void {
    const info = (this.constructor as typeof IridiaCard).info;
    if (!config || typeof config !== "object") throw new Error("This card needs a config.");
    const problem = check(info.options, config);
    if (problem) throw new Error(problem);
    this.written = config;
    this.config = withDefaults(info.options, config) as C;
    this.configured();
  }

  /** Templates that Home Assistant has to work out for this card. */
  protected templates(): string[] {
    return [];
  }

  /** Called after each new config. */
  protected configured(): void {}

  connectedCallback(): void {
    super.connectedCallback();
    layer().addEventListener("change", this.layerChanged);
    this.layerChanged();
    this.themeSeen = undefined;
    this.requestUpdate();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    layer().removeEventListener("change", this.layerChanged);
    this.follow([]);
  }

  protected updated(_changed: PropertyValues): void {
    if (this.isConnected) this.follow(this.templates());
  }

  /** Listens to exactly these templates; Home Assistant sends each new result. */
  private follow(templates: string[]): void {
    const connection = this.hass?.connection;
    for (const [t, sub] of this.templateSubs) {
      if (templates.includes(t)) continue;
      this.templateSubs.delete(t);
      void sub.then((stop) => stop?.());
    }
    if (!connection) return;
    for (const template of new Set(templates)) {
      if (this.templateSubs.has(template)) continue;
      const sub = connection.subscribeMessage<{ result?: unknown; error?: string }>(
        (m) => {
          if (m.error !== undefined) console.warn("Iridia: template error:", m.error);
          else {
            this.rendered = { ...this.rendered, [template]: String(m.result ?? "").trim() };
            this.requestUpdate();
          }
        },
        { type: "render_template", template, report_errors: true },
      );
      this.templateSubs.set(
        template,
        sub.catch((err: unknown) => {
          console.warn("Iridia: template failed:", err);
          return undefined;
        }),
      );
    }
  }

  private layerChanged = (): void => {
    this.isOut = !this.floating && !!this.written && layer().isOut(this.written);
  };

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (!this.config) return false;
    if (changed.has("hass")) feedHass(this.hass);
    if (changed.size !== 1 || !changed.has("hass")) return true;
    const old = changed.get("hass") as Hass | undefined;
    if (!old || old.themes !== this.hass?.themes || old.locale !== this.hass?.locale) return true;
    return this.watched().some((id) => id && old.states[id] !== this.hass?.states[id]);
  }

  protected willUpdate(_changed: PropertyValues): void {
    this.readTheme();
    this.applyVars();
  }

  /** Light or dark is read from the text colour, so it also follows a view's own theme. */
  private readTheme(): void {
    const theme = this.hass?.themes ?? null;
    if (this.themeSeen === theme || !this.isConnected) return;
    this.themeSeen = theme;
    this.dark = brightness(getComputedStyle(this).color) > 0.5;
    this.toggleAttribute("light", !this.dark);
  }

  private applyVars(): void {
    const c = this.config;
    const vars = lookVars(c);
    if (c.accent) vars["--ir-accent"] = vars["--ir-lights"] = this.color(c.accent);
    const tint = cssSafe(c.tint);
    if (tint) vars["--ir-tint"] = this.color(tint);
    for (const v of this.vars) if (!(v in vars)) this.style.removeProperty(v);
    for (const [k, v] of Object.entries(vars)) this.style.setProperty(k, v);
    this.vars = Object.keys(vars);
    this.toggleAttribute("still", c.animate === false);
  }

  protected color(value: unknown, fallback?: string): string {
    return color(value, this.dark, fallback);
  }

  /** Runs what an item does on a tap, hold or double tap. */
  protected act(item: Tappable, g: Gesture): void {
    run(this, this.hass, item, g);
  }

  /** Makes a part of the card react to taps for an item. */
  protected press(item: Tappable) {
    return press(
      canTap(item) ? (g) => this.act(item, g) : undefined,
      !!item.double_tap_action && item.double_tap_action.action !== "none",
    );
  }

  /** Default title when none was set. */
  protected heading(): string | undefined {
    return this.config.title;
  }

  /** Something at the end of the title bar. */
  protected extra(): unknown {
    return nothing;
  }

  protected defaultIcon(): string | undefined {
    return undefined;
  }

  protected render(): unknown {
    const c = this.config;
    const look = c.look === "theme" || c.look === "none" ? `look-${c.look}` : "";
    const cls = `${look} ${c.shadow === false ? "flat" : ""}`;
    if (this.isOut)
      return html`<ha-card class=${cls}>
        <div class="body out">
          <span class="soft">${this.heading() ?? "This card"} is in a floating window.</span>
          <button class="pill" @click=${() => layer().putBack(this.written)}>Put back</button>
        </div>
      </ha-card>`;
    return html`<ha-card class=${cls}>
      ${this.head()}
      <div class="body">${this.body()}</div>
    </ha-card>`;
  }

  private head(): TemplateResult | typeof nothing {
    const c = this.config;
    const title = this.heading();
    const extra = this.extra();
    if (this.floating || (!c.header && !c.pop_out)) return nothing;
    if (!title && extra === nothing && !c.pop_out) return nothing;
    const item = tappable({ tap_action: c.tap_action, hold_action: c.hold_action });
    const ic = c.icon ?? this.defaultIcon();
    return html`<div class="head">
      ${c.header && title && c.show_icon && ic ? html`<ha-icon .icon=${ic}></ha-icon>` : nothing}
      ${
        !c.header || !title
          ? html`<h3></h3>`
          : canTap(item)
            ? html`<h3>
                <button class="one" ${this.press(item)}>
                  ${title}${
                    opensPage(c.tap_action)
                      ? html`<ha-icon class="go" .icon=${"mdi:chevron-right"}></ha-icon>`
                      : nothing
                  }
                </button>
              </h3>`
            : html`<h3 class="one">${title}</h3>`
      }
      ${c.header ? extra : nothing}
      ${
        c.pop_out
          ? html`<button class="icon" title="Pop out" aria-label="Pop out" @click=${this.popOut}>
              <ha-icon .icon=${"mdi:open-in-new"}></ha-icon>
            </button>`
          : nothing
      }
    </div>`;
  }

  private popOut = (): void => {
    const r = this.getBoundingClientRect();
    layer().popOut(
      this.written,
      { title: this.heading(), icon: this.config.icon ?? this.defaultIcon() },
      r,
      {
        source: this,
        hass: this.hass,
      },
    );
  };

  protected note(message: string): TemplateResult {
    return html`<div class="note">${message}</div>`;
  }

  getCardSize(): number {
    return 4;
  }

  getGridOptions(): Record<string, unknown> {
    const g = (this.constructor as typeof IridiaCard).info.grid;
    return { columns: 6, rows: "auto", min_columns: 3, ...g };
  }

  static getStubConfig(hass?: Hass): Record<string, unknown> {
    return this.info.stub(hass);
  }

  static async getConfigElement(): Promise<HTMLElement> {
    const { createEditor } = await import("./editor");
    return createEditor(this.info);
  }
}
