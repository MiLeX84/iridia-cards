import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleVars } from "../elements/style-vars";
import { brightness, color, cssSafe } from "./colors";
import type { CardConfig, CardElement, Hass } from "./ha";
import { lookVars, shell, type LookConfig } from "./looks";

export type PopupMode = "auto" | "sheet" | "center" | "side" | "full";

export interface PopupConfig extends LookConfig {
  title?: string;
  icon?: string;
  mode?: PopupMode;
  width?: number;
  columns?: number;
  max_columns?: number;
  close_after?: number;
  close_outside?: boolean;
  cards?: CardConfig[];
}

interface Origin {
  source?: HTMLElement;
  hass?: Hass;
  hash?: string;
}

interface OpenPopup {
  config: PopupConfig;
  hash: string;
  /** Opened by us, so closing goes one step back in the browser. */
  pushed: boolean;
  vars: Record<string, string>;
}

interface Win {
  key: string;
  config: CardConfig;
  title?: string;
  icon?: string;
  x: number;
  y: number;
  w: number;
  h?: number;
  vars: Record<string, string>;
}

const STORE = "iridia.windows";
const AUTO_HASH = "#iridia";

export const keyOf = (config: CardConfig): string => JSON.stringify(config);

/** Theme variables set on the elements around `el` (a view can have its own theme). */
export function themeVars(el?: HTMLElement): Record<string, string> {
  const out: Record<string, string> = {};
  let n: Node | null = el ?? null;
  while (n && n !== document.documentElement) {
    if (n instanceof HTMLElement && n !== el) {
      for (const p of Array.from(n.style)) {
        if (p.startsWith("--") && !p.startsWith("--ir-") && p !== "--iridia-stretch" && !(p in out))
          out[p] = n.style.getPropertyValue(p);
      }
    }
    n = n instanceof ShadowRoot ? n.host : (n.parentNode ?? null);
  }
  return out;
}

/** One layer above the dashboard, below Home Assistant's own dialogs. */
export class IridiaLayer extends LitElement {
  static properties = {
    hass: { attribute: false },
    popup: { state: true },
    spread: { state: true },
    windows: { state: true },
  };

  hass?: Hass;
  private popup?: OpenPopup;
  private windows: Win[] = [];
  /** Columns of an open pop-up that is too long for the screen. */
  private spread = 1;
  private sized = new ResizeObserver(() => this.widen());
  private named = new Map<string, { config: PopupConfig; source: HTMLElement }>();
  private cards = new Map<string, CardElement>();
  private closeTimer?: ReturnType<typeof setTimeout>;
  private back?: HTMLElement;
  private top = 1;

  constructor() {
    super();
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
      if (Array.isArray(saved)) this.windows = saved.filter((w: Win) => w?.key && w.config?.type);
    } catch {
      // Storage is off or holds something else: start without windows.
    }
  }

  connectedCallback(): void {
    super.connectedCallback();
    for (const t of ["popstate", "hashchange", "location-changed"])
      window.addEventListener(t, this.route);
    window.addEventListener("keydown", this.keys);
    window.addEventListener("resize", this.fit);
    this.fit();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const t of ["popstate", "hashchange", "location-changed"])
      window.removeEventListener(t, this.route);
    window.removeEventListener("keydown", this.keys);
    window.removeEventListener("resize", this.fit);
  }

  /* Pop-ups ---------------------------------------------------------- */

  /** A pop-up card on the dashboard makes itself known by its hash. */
  register(hash: string, config: PopupConfig, source: HTMLElement): void {
    this.named.set(hash, { config, source });
    if (this.popup?.hash === hash) this.show(config, hash, this.popup.pushed, source);
    else this.route();
  }

  unregister(hash: string, source: HTMLElement): void {
    if (this.named.get(hash)?.source === source) this.named.delete(hash);
  }

  openNamed(name: string): void {
    const hash = name.startsWith("#") ? name : `#${name}`;
    if (location.hash === hash) return this.route();
    history.pushState({ iridia: true }, "", hash);
    this.route();
  }

  open(config: PopupConfig, origin: Origin = {}): void {
    if (origin.hass) feedHass(origin.hass);
    this.back = deepFocus();
    // The hash makes the phone's back button close the pop-up.
    if (location.hash !== AUTO_HASH) history.pushState({ iridia: true }, "", AUTO_HASH);
    this.show(config, AUTO_HASH, true, origin.source);
  }

  close(): void {
    const p = this.popup;
    if (!p) return;
    if (location.hash === p.hash) {
      if (p.pushed) return history.back();
      history.replaceState(null, "", location.pathname + location.search);
    }
    this.hide();
  }

  private show(config: PopupConfig, hash: string, pushed: boolean, source?: HTMLElement): void {
    this.popup = { config, hash, pushed, vars: themeVars(source) };
    this.spread = 1;
    clearTimeout(this.closeTimer);
    if (config.close_after)
      this.closeTimer = setTimeout(() => this.close(), config.close_after * 1000);
    this.block(true);
    void this.updateComplete.then(() => {
      const pop = this.renderRoot.querySelector<HTMLElement>(".pop");
      pop?.focus({ preventScroll: true });
      this.sized.disconnect();
      const all = pop?.querySelector("iridia-card-list")?.shadowRoot?.querySelector(".all");
      if (all) this.sized.observe(all);
    });
  }

  private hide(): void {
    this.popup = undefined;
    this.sized.disconnect();
    clearTimeout(this.closeTimer);
    this.block(false);
    this.back?.focus({ preventScroll: true });
    this.back = undefined;
  }

  /** Puts the cards in columns when one column is taller than the screen and there is room. */
  private widen(): void {
    const p = this.popup;
    const most = Math.min(4, p?.config.max_columns ?? 2);
    if (!p || most < 2 || this.spread > 1) return;
    const { mode = "auto", columns = 1, cards = [], width = 560 } = p.config;
    if (!["auto", "center"].includes(mode) || columns > 1) return;
    const full = (c: CardConfig) => {
      const n = (c.grid_options as { columns?: number | "full" } | undefined)?.columns;
      return n === undefined || n === "full" || n >= 12;
    };
    if (cards.length < 2 || !cards.every(full)) return;
    const list = this.renderRoot.querySelector<HTMLElement>(".pop iridia-card-list");
    if (!list || list.scrollHeight <= list.clientHeight + 4) return;
    const fits = Math.floor((innerWidth - 28) / Math.min(width, 380));
    const need = Math.ceil(list.scrollHeight / Math.max(list.clientHeight, 1));
    this.spread = Math.max(1, Math.min(most, fits, need, cards.length));
  }

  /** Keeps keyboard and screen readers out of the page behind an open pop-up. */
  private block(on: boolean): void {
    const main = this.parentNode?.querySelector<HTMLElement>("home-assistant-main, main");
    if (main) main.inert = on;
  }

  private route = (): void => {
    const hash = location.hash;
    if (this.popup && this.popup.hash !== hash) this.hide();
    const n = this.named.get(hash);
    if (n && this.popup?.hash !== hash) {
      this.back = deepFocus();
      const pushed = (history.state as { iridia?: boolean } | null)?.iridia === true;
      this.show(n.config, hash, pushed, n.source);
    } else if (hash === AUTO_HASH && !this.popup) {
      // Left over after a reload; its content is gone.
      history.replaceState(null, "", location.pathname + location.search);
    }
  };

  private keys = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && this.popup && !e.defaultPrevented) this.close();
  };

  /* Floating windows -------------------------------------------------- */

  isOut(config: CardConfig): boolean {
    if (!this.windows.length) return false;
    const key = keyOf(config);
    return this.windows.some((w) => w.key === key);
  }

  popOut(
    config: CardConfig,
    head: { title?: string; icon?: string },
    from: DOMRect,
    origin: Origin,
  ): void {
    if (origin.hass) feedHass(origin.hass);
    const w = Math.min(Math.max(from.width, 260), 620, innerWidth - 16);
    this.windows = [
      ...this.windows,
      {
        key: keyOf(config),
        config,
        ...head,
        x: from.left + 18,
        y: from.top + 18,
        w,
        vars: themeVars(origin.source),
      },
    ];
    this.fit();
    this.save();
  }

  putBack(config: CardConfig): void {
    this.closeWindow(keyOf(config));
  }

  private closeWindow(key: string): void {
    this.windows = this.windows.filter((w) => w.key !== key);
    this.cards.delete(key);
    this.save();
  }

  private save(): void {
    try {
      localStorage.setItem(STORE, JSON.stringify(this.windows));
    } catch {
      // Not saved: the windows are then gone after a reload.
    }
    this.dispatchEvent(new Event("change"));
  }

  /** Keeps every window reachable when the screen changes. */
  private fit = (): void => {
    this.spread = 1;
    this.windows = this.windows.map((w) => {
      const width = Math.min(w.w, innerWidth - 16);
      return {
        ...w,
        w: width,
        x: Math.max(8, Math.min(w.x, innerWidth - width - 8)),
        y: Math.max(8, Math.min(w.y, innerHeight - 64)),
      };
    });
  };

  private grab(e: PointerEvent, w: Win, resize: boolean): void {
    if (e.button || (e.target as Element).closest("button")) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    const box = el.closest<HTMLElement>(".win")!;
    const start = { x: e.clientX, y: e.clientY, wx: w.x, wy: w.y, w: w.w, h: box.offsetHeight };
    this.raise(box);
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const dx = m.clientX - start.x;
      const dy = m.clientY - start.y;
      const next = resize
        ? { w: Math.max(220, start.w + dx), h: Math.max(120, start.h + dy) }
        : { x: start.wx + dx, y: start.wy + dy };
      this.windows = this.windows.map((o) => (o.key === w.key ? { ...o, ...next } : o));
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      this.fit();
      this.save();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  private nudge(e: KeyboardEvent, w: Win): void {
    const step = {
      ArrowLeft: [-20, 0],
      ArrowRight: [20, 0],
      ArrowUp: [0, -20],
      ArrowDown: [0, 20],
    }[e.key];
    if (!step || (e.target as Element).closest("button")) return;
    e.preventDefault();
    this.windows = this.windows.map((o) =>
      o.key === w.key ? { ...o, x: o.x + step[0], y: o.y + step[1] } : o,
    );
    this.fit();
    this.save();
  }

  private raise(box: HTMLElement): void {
    box.style.zIndex = String(++this.top);
  }

  private card(w: Win): CardElement {
    let el = this.cards.get(w.key);
    if (!el) {
      el = document.createElement(w.config.type.replace(/^custom:/, "")) as CardElement;
      (el as { floating?: boolean }).floating = true;
      try {
        el.setConfig?.({ ...w.config, look: "none", pop_out: false });
      } catch (err) {
        console.warn("[iridia] A floating card could not be restored:", err);
      }
      this.cards.set(w.key, el);
    }
    el.hass = this.hass;
    return el;
  }

  /* Drawing ----------------------------------------------------------- */

  /** Light or dark, from the text colour that the copied theme gives. */
  private surface(c: LookConfig, vars: Record<string, string>): Record<string, string> {
    const ink = vars["--primary-text-color"] ?? "var(--primary-text-color)";
    const probe = document.createElement("i");
    probe.style.color = ink;
    document.body.append(probe);
    const dark = brightness(getComputedStyle(probe).color) > 0.5;
    probe.remove();
    const out: Record<string, string> = {
      ...vars,
      "--ir-fill": "0.8",
      "color-scheme": dark ? "dark" : "light",
    };
    if (!vars["--iridia-tint"]) out["--ir-tint"] = dark ? "#0c1e28" : "#ffffff";
    // The layer sits outside the page, so the values of the page have to be passed on.
    for (const k of ["tint", "accent", "edge", "line", "blur", "radius", "pad"])
      if (vars[`--iridia-${k}`]) out[`--ir-${k}`] = vars[`--iridia-${k}`];
    Object.assign(out, lookVars({ ...c, look: c.look ?? "auto" } as LookConfig));
    if (c.accent) out["--ir-accent"] = color(c.accent, dark);
    const tint = cssSafe(c.tint);
    if (tint) out["--ir-tint"] = color(tint, dark);
    return out;
  }

  private bar(title: string | undefined, ic: string | undefined, label: string, close: () => void) {
    return html`${ic ? html`<ha-icon .icon=${ic}></ha-icon>` : nothing}
      <h3 class="one" id="t">${title ?? ""}</h3>
      <button class="icon" title=${label} aria-label=${label} @click=${close}>
        <ha-icon .icon=${"mdi:close"}></ha-icon>
      </button>`;
  }

  private popupView(p: OpenPopup): TemplateResult {
    const c = p.config;
    const mode = c.mode ?? "auto";
    const vars = {
      ...this.surface(c, p.vars),
      ...(c.width || this.spread > 1
        ? { "--w": `${(c.width ?? 560) * this.spread}px`, "--spread": String(this.spread) }
        : {}),
    };
    return html`<div
      class="veil"
      @click=${(e: Event) => {
        if (e.target === e.currentTarget && c.close_outside !== false) this.close();
      }}
    >
      <section
        class="pop panel ${mode}"
        style=${styleVars(vars)}
        role="dialog"
        aria-modal="true"
        aria-label=${c.title ?? "Pop-up"}
        tabindex="-1"
      >
        <header class="head" @pointerdown=${(e: PointerEvent) => this.pull(e)}>
          <i class="grip"></i>
          ${this.bar(c.title, c.icon, "Close", () => this.close())}
        </header>
        <iridia-card-list
          .hass=${this.hass}
          .cards=${c.cards ?? []}
          .columns=${c.columns ?? 1}
          ?spread=${this.spread > 1}
        ></iridia-card-list>
      </section>
    </div>`;
  }

  /** A sheet follows the finger down and closes when pulled far enough. */
  private pull(e: PointerEvent): void {
    if ((e.target as Element).closest("button")) return;
    const el = e.currentTarget as HTMLElement;
    const pop = el.closest<HTMLElement>(".pop")!;
    if (getComputedStyle(pop).getPropertyValue("--sheet").trim() !== "1") return;
    el.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    let dy = 0;
    const move = (m: PointerEvent) => {
      dy = Math.max(0, m.clientY - y0);
      pop.style.translate = `0 ${dy}px`;
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      pop.style.translate = "";
      if (dy > 110) this.close();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  private windowView(w: Win): TemplateResult {
    const vars = this.surface(w.config as LookConfig, w.vars ?? {});
    return html`<section
      class="win panel"
      aria-label=${w.title ?? "Floating card"}
      style=${styleVars({
        ...vars,
        left: `${w.x}px`,
        top: `${w.y}px`,
        width: `${w.w}px`,
        ...(w.h ? { height: `${w.h}px` } : {}),
      })}
    >
      <header
        class="head"
        tabindex="0"
        title="Drag to move, or use the arrow keys"
        @pointerdown=${(e: PointerEvent) => this.grab(e, w, false)}
        @keydown=${(e: KeyboardEvent) => this.nudge(e, w)}
      >
        ${this.bar(w.title, w.icon, "Put back", () => this.closeWindow(w.key))}
      </header>
      <div class="hold">${this.card(w)}</div>
      <i class="corner" @pointerdown=${(e: PointerEvent) => this.grab(e, w, true)}></i>
    </section>`;
  }

  protected render(): unknown {
    return html`${repeat(
      this.windows,
      (w) => w.key,
      (w) => this.windowView(w),
    )}
    ${this.popup ? this.popupView(this.popup) : nothing}`;
  }

  static styles = [
    shell,
    css`
      :host {
        position: fixed;
        inset: 0;
        height: auto;
        z-index: 7;
        pointer-events: none;
        font-family: var(--ha-font-family-body, Roboto, system-ui, sans-serif);
      }
      .panel {
        color: var(--primary-text-color, #f4f8f8);
        --ir-ink: var(--primary-text-color, #f4f8f8);
        --ir-soft: color-mix(in srgb, var(--ir-ink) 80%, transparent);
        --ir-accent-text: var(--ir-accent);
        --ir-track: color-mix(in srgb, var(--ir-ink) 14%, transparent);
        pointer-events: auto;
        display: flex;
        flex-direction: column;
        background: color-mix(in srgb, var(--ir-tint) calc(var(--ir-fill) * 100%), transparent);
        -webkit-backdrop-filter: blur(var(--ir-blur)) saturate(1.5);
        backdrop-filter: blur(var(--ir-blur)) saturate(1.5);
        border: 1px solid
          color-mix(in srgb, var(--ir-edge) calc(var(--ir-line) * 100%), transparent);
        border-radius: var(--ir-radius);
        box-shadow: 0 26px 70px rgb(0 0 0 / 0.42);
      }
      .panel > .head {
        flex: none;
        padding: 14px var(--ir-pad) 10px;
        user-select: none;
        -webkit-user-select: none;
      }
      .win {
        position: absolute;
        max-height: calc(100vh - 16px);
        overflow: hidden;
      }
      .win > .head {
        cursor: grab;
        touch-action: none;
      }
      .win > .head:active {
        cursor: grabbing;
      }
      .hold {
        flex: 1;
        min-height: 0;
        overflow: auto;
        padding: 0 var(--ir-pad) var(--ir-pad);
      }
      .corner {
        position: absolute;
        inset: auto 0 0 auto;
        width: 26px;
        height: 26px;
        cursor: nwse-resize;
        touch-action: none;
      }
      .corner::after {
        content: "";
        position: absolute;
        inset: auto 9px 9px auto;
        width: 8px;
        height: 8px;
        border: solid var(--ir-soft);
        border-width: 0 2px 2px 0;
        border-radius: 0 0 4px 0;
      }
      .veil {
        position: fixed;
        inset: 0;
        z-index: 100000;
        pointer-events: auto;
        background: rgb(0 0 0 / 0.42);
      }
      .pop {
        position: absolute;
        outline: none;
        overflow: hidden;
        --ir-gap: 12px;
      }
      .pop iridia-card-list {
        overflow: auto;
        overscroll-behavior: contain;
        padding: 4px var(--ir-pad) calc(var(--ir-pad) + env(safe-area-inset-bottom));
      }
      .grip {
        display: none;
      }
      .pop,
      .pop.center {
        inset: 50% auto auto 50%;
        transform: translate(-50%, -50%);
        width: min(var(--w, 560px), calc(100vw - 28px));
        max-height: 88vh;
        max-height: 88dvh;
      }
      .pop.side {
        inset: 12px 12px 12px auto;
        transform: none;
        width: min(var(--w, 420px), calc(100vw - 24px));
        max-height: none;
      }
      .pop.full {
        inset: 12px;
        transform: none;
        width: auto;
        max-height: none;
      }
      .pop.sheet {
        --sheet: 1;
        inset: auto 0 0;
        margin: auto;
        transform: none;
        width: min(var(--w, 640px), 100vw);
        border-radius: var(--ir-radius) var(--ir-radius) 0 0;
      }
      @media (max-width: 640px) {
        .pop.auto {
          --sheet: 1;
          inset: auto 0 0;
          transform: none;
          width: 100vw;
          border-radius: var(--ir-radius) var(--ir-radius) 0 0;
        }
        .pop.auto > .head {
          position: relative;
          padding-top: 22px;
          touch-action: none;
        }
        .pop.auto .grip {
          display: block;
        }
      }
      .pop.sheet > .head {
        position: relative;
        padding-top: 22px;
        touch-action: none;
      }
      .pop.sheet .grip {
        display: block;
      }
      .grip {
        position: absolute;
        inset: 9px 0 auto;
        margin: auto;
        width: 40px;
        height: 4px;
        border-radius: 2px;
        background: var(--ir-soft);
        opacity: 0.6;
      }
      @media (prefers-reduced-motion: no-preference) {
        .veil {
          animation: fade 0.18s ease-out;
        }
        .pop {
          animation: rise 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
        }
        .pop.side {
          animation-name: slide;
        }
        @keyframes fade {
          from {
            opacity: 0;
          }
        }
        @keyframes rise {
          from {
            translate: 0 40px;
          }
        }
        @keyframes slide {
          from {
            translate: 60px 0;
          }
        }
      }
    `,
  ];
}

function deepFocus(): HTMLElement | undefined {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement ? el : undefined;
}

type Provider = HTMLElement & { provideHass?(el: HTMLElement): void };

let instance: IridiaLayer | undefined;
let provided = false;

/** The one layer, made on first use. */
export function layer(): IridiaLayer {
  if (instance?.isConnected) return instance;
  instance ??= document.createElement("iridia-layer") as IridiaLayer;
  const app = document.querySelector<Provider>("home-assistant");
  (app?.shadowRoot ?? document.body).append(instance);
  if (app?.provideHass && !provided) {
    provided = true;
    app.provideHass(instance);
  }
  return instance;
}

/** Outside Home Assistant (the demo page) the cards pass their hass on. */
export function feedHass(hass?: Hass): void {
  if (!provided && instance && hass) instance.hass = hass;
}

/** `fire-dom-event` from any other card can open a pop-up: `iridia: { popup: … }`. */
export function listen(): void {
  window.addEventListener("ll-custom", (ev) => {
    const popup = (ev as CustomEvent<{ iridia?: { popup?: PopupConfig | string } }>).detail?.iridia
      ?.popup;
    if (typeof popup === "string") layer().openNamed(popup);
    else if (popup) layer().open(popup, { source: ev.composedPath()[0] as HTMLElement });
  });
}
